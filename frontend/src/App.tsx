import { ChangeEvent, FormEvent, useMemo, useState } from "react";
import {
  resolveApiUrl,
  startInterview,
  startInterviewWithFile,
  submitAnswer,
} from "./api";

type Stage = "resume" | "interview" | "feedback";

type AnswerEntry = {
  question: string;
  answer: string;
};

type FeedbackSection = {
  strengths: string[];
  gaps: string[];
  depthAssessment: string;
  rating: string;
  verdict: string;
};

function parseFeedback(feedbackText: string): FeedbackSection {
  const sections = {
    strengths: [] as string[],
    gaps: [] as string[],
    depthAssessment: [] as string[],
    rating: [] as string[],
    verdict: [] as string[],
  };

  const headingMatchers: Array<{
    test: (line: string) => boolean;
    key: keyof typeof sections;
  }> = [
    { test: (line) => /1\)\s*Strengths/i.test(line), key: "strengths" },
    { test: (line) => /2\)\s*Gaps and Risks/i.test(line), key: "gaps" },
    { test: (line) => /3\)\s*Technical Depth Assessment/i.test(line), key: "depthAssessment" },
    { test: (line) => /4\)\s*Rating/i.test(line), key: "rating" },
    { test: (line) => /5\)\s*Final Verdict/i.test(line), key: "verdict" },
  ];

  let activeSection: keyof typeof sections | null = null;

  for (const rawLine of feedbackText.split("\n")) {
    const line = rawLine.trim();
    if (!line) continue;

    const normalizedLine = line.replace(/^\*\*|\*\*$/g, "").trim();
    const matchedHeading = headingMatchers.find(({ test }) => test(normalizedLine));
    if (matchedHeading) {
      activeSection = matchedHeading.key;
      continue;
    }

    if (!activeSection) continue;

    const cleanedLine = line.replace(/^[-*]\s*/, "").trim();
    sections[activeSection].push(cleanedLine);
  }

  const ratingMatch = sections.rating.join(" ").match(/Rating:\s*([^\n]+)/i);

  return {
    strengths: sections.strengths,
    gaps: sections.gaps,
    depthAssessment: sections.depthAssessment.join(" ").trim(),
    rating: ratingMatch?.[1]?.trim() ?? "N/A",
    verdict: sections.verdict.join(" ").trim(),
  };
}

function App() {
  const [stage, setStage] = useState<Stage>("resume");
  const [resumeText, setResumeText] = useState("");
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [sessionId, setSessionId] = useState("");
  const [currentQuestion, setCurrentQuestion] = useState("");
  const [questionIndex, setQuestionIndex] = useState(0);
  const [totalQuestions, setTotalQuestions] = useState(0);
  const [answer, setAnswer] = useState("");
  const [answers, setAnswers] = useState<AnswerEntry[]>([]);
  const [topics, setTopics] = useState<string[]>([]);
  const [currentQuestionAudioUrl, setCurrentQuestionAudioUrl] = useState("");
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const feedbackSummary = useMemo(() => parseFeedback(feedback), [feedback]);

  const progressLabel = useMemo(() => {
    if (!totalQuestions || !questionIndex) return "";
    return `Question ${questionIndex} of ${totalQuestions}`;
  }, [questionIndex, totalQuestions]);

  const onFileUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setResumeFile(file);

    // Prefill textarea for plain-text files; PDFs are parsed by backend upload path.
    if (file.name.toLowerCase().endsWith(".txt")) {
      const text = await file.text();
      setResumeText(text);
    } else {
      setResumeText("");
    }
  };

  const handleStart = async (event: FormEvent) => {
    event.preventDefault();
    setError("");

    if (!resumeText.trim() && !resumeFile) {
      setError("Please paste resume text or upload a .txt/.pdf file.");
      return;
    }

    setLoading(true);
    try {
      const data = resumeText.trim()
        ? await startInterview(resumeText.trim())
        : await startInterviewWithFile(resumeFile as File);
      setSessionId(data.session_id);
      setCurrentQuestion(data.question);
      setCurrentQuestionAudioUrl(resolveApiUrl(data.question_audio_url));
      setQuestionIndex(data.question_index);
      setTotalQuestions(data.total_questions);
      setTopics(data.topics ?? []);
      setAnswers([]);
      setAnswer("");
      setStage("interview");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start interview.");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitAnswer = async (event: FormEvent) => {
    event.preventDefault();
    setError("");

    if (!answer.trim()) {
      setError("Please enter an answer before submitting.");
      return;
    }

    setLoading(true);
    try {
      const submittedAnswer = answer.trim();
      const data = await submitAnswer(sessionId, submittedAnswer);
      setAnswers((prev) => [...prev, { question: currentQuestion, answer: submittedAnswer }]);
      setAnswer("");

      if (data.done) {
        setFeedback(data.feedback ?? "Interview complete.");
        if (data.topics?.length) {
          setTopics(data.topics);
        }
        setCurrentQuestionAudioUrl("");
        setStage("feedback");
      } else {
        setCurrentQuestion(data.question ?? "");
        setCurrentQuestionAudioUrl(resolveApiUrl(data.question_audio_url));
        setQuestionIndex(data.question_index ?? questionIndex + 1);
        setTotalQuestions(data.total_questions ?? totalQuestions);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit answer.");
    } finally {
      setLoading(false);
    }
  };

  const resetFlow = () => {
    setStage("resume");
    setSessionId("");
    setResumeFile(null);
    setCurrentQuestion("");
    setCurrentQuestionAudioUrl("");
    setQuestionIndex(0);
    setTotalQuestions(0);
    setAnswer("");
    setAnswers([]);
    setTopics([]);
    setFeedback("");
    setError("");
  };

  return (
    <div className="page-shell">
      <div className="background-glow" />
      <main className="card">
        <header>
          <p className="eyebrow">AI Interview Lab</p>
          <h1>Virtual Interviewer</h1>
          <p className="subtle">Resume-tailored interview questions powered by Gemini.</p>
        </header>

        {topics.length > 0 && (
          <section className="topics">
            {topics.map((topic) => (
              <span key={topic}>{topic}</span>
            ))}
          </section>
        )}

        {error && <p className="error">{error}</p>}

        {stage === "resume" && (
          <form onSubmit={handleStart} className="panel">
            <label htmlFor="resume-text">Paste Resume</label>
            <textarea
              id="resume-text"
              value={resumeText}
              onChange={(e) => setResumeText(e.target.value)}
              placeholder="Paste your resume text here..."
              rows={10}
            />

            <label htmlFor="resume-file">or Upload TXT/PDF</label>
            <input
              id="resume-file"
              type="file"
              accept=".txt,.pdf,text/plain,application/pdf"
              onChange={onFileUpload}
            />
            {resumeFile && <p className="subtle">Selected file: {resumeFile.name}</p>}

            <button type="submit" disabled={loading}>
              {loading ? "Generating interview..." : "Start Interview"}
            </button>
          </form>
        )}

        {stage === "interview" && (
          <form onSubmit={handleSubmitAnswer} className="panel">
            <p className="progress">{progressLabel}</p>
            <h2>{currentQuestion}</h2>

            {currentQuestionAudioUrl && (
              <div className="audio-card">
                <div className="audio-header">
                  <span className="section-label">Audio Question</span>
                  <p className="subtle">Press play to listen to the current question.</p>
                </div>
                <audio controls src={currentQuestionAudioUrl} className="audio-player" />
              </div>
            )}

            <label htmlFor="answer">Your Answer</label>
            <textarea
              id="answer"
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              placeholder="Type your answer..."
              rows={6}
            />

            <button type="submit" disabled={loading}>
              {loading ? "Submitting..." : "Submit Answer"}
            </button>
          </form>
        )}

        {stage === "feedback" && (
          <section className="panel feedback-panel">
            <div className="feedback-header">
              <div>
                <p className="section-label">Interview complete</p>
                <h2>Feedback Summary</h2>
                <p className="subtle">
                  Critical technical review of your software engineering interview performance.
                </p>
              </div>
              <div className="rating-card">
                <span className="rating-label">Rating</span>
                <strong>{feedbackSummary.rating}</strong>
              </div>
            </div>

            {topics.length > 0 && (
              <div className="result-row">
                {topics.map((topic) => (
                  <span key={topic} className="result-chip">
                    {topic}
                  </span>
                ))}
              </div>
            )}

            <div className="result-grid">
              <article className="result-card positive">
                <h3>Strengths</h3>
                <ul>
                  {feedbackSummary.strengths.length > 0 ? (
                    feedbackSummary.strengths.map((item) => <li key={item}>{item}</li>)
                  ) : (
                    <li>{feedback}</li>
                  )}
                </ul>
              </article>

              <article className="result-card critical">
                <h3>Gaps and Risks</h3>
                <ul>
                  {feedbackSummary.gaps.length > 0 ? (
                    feedbackSummary.gaps.map((item) => <li key={item}>{item}</li>)
                  ) : (
                    <li>Technical gaps were not parsed cleanly.</li>
                  )}
                </ul>
              </article>

              <article className="result-card span-2">
                <h3>Technical Depth Assessment</h3>
                <p>{feedbackSummary.depthAssessment || feedback}</p>
              </article>

              <article className="result-card span-2">
                <h3>Final Verdict</h3>
                <p>{feedbackSummary.verdict || feedback}</p>
              </article>
            </div>

            <div className="result-footer">
              <p className="subtle">Answered questions: {answers.length}</p>
              <button type="button" onClick={resetFlow}>
                Start New Interview
              </button>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

export default App;

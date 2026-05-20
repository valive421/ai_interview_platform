import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  resolveApiUrl,
  startInterview,
  startInterviewWithFile,
  submitAnswer,
} from "./api";
import { startWavRecording, type RecordingSession } from "./voice";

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

function normalizeFeedbackText(value: string) {
  return value
    .replace(/\*/g, "")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .trim();
}

function pushUniqueLine(lines: string[], value: string) {
  const cleanedValue = normalizeFeedbackText(value);
  if (!cleanedValue) return;
  if (lines[lines.length - 1] === cleanedValue) return;
  lines.push(cleanedValue);
}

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
    const line = normalizeFeedbackText(rawLine);
    if (!line) continue;

    const matchedHeading = headingMatchers.find(({ test }) => test(line));
    if (matchedHeading) {
      activeSection = matchedHeading.key;
      continue;
    }

    if (!activeSection) continue;

    const cleanedLine = line.replace(/^[-•\d.)\s]+/, "").trim();
    pushUniqueLine(sections[activeSection], cleanedLine);
  }

  const ratingMatch = feedbackText.match(/(?:^|\b)Rating\s*[:\-]?\s*([0-9]+(?:\.[0-9]+)?\s*\/\s*10|[0-9]+(?:\.[0-9]+)?\s*\/\s*10|[0-9]+(?:\.[0-9]+)?)/i);
  const extractedRating = ratingMatch?.[1]?.replace(/\s+/g, "") ?? "N/A";

  const cleanSection = (items: string[]) => items.filter((item, index) => item && items.indexOf(item) === index);

  return {
    strengths: cleanSection(sections.strengths),
    gaps: cleanSection(sections.gaps),
    depthAssessment: cleanSection(sections.depthAssessment).join(" ").trim(),
    rating: extractedRating,
    verdict: cleanSection(sections.verdict).join(" ").trim(),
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
  const [currentQuestionPlayed, setCurrentQuestionPlayed] = useState("");
  const [candidateAudioFile, setCandidateAudioFile] = useState<File | null>(null);
  const [candidateAudioUrl, setCandidateAudioUrl] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const [recordingError, setRecordingError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const recordingSessionRef = useRef<RecordingSession | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const autoRecordQuestionRef = useRef("");

  const feedbackSummary = useMemo(() => parseFeedback(feedback), [feedback]);
  const sanitizedFeedback = useMemo(() => normalizeFeedbackText(feedback), [feedback]);

  useEffect(() => {
    if (!currentQuestionAudioUrl) return;
    if (currentQuestionPlayed === currentQuestionAudioUrl) return;

    const audio = audioRef.current;
    if (!audio) return;

    audio.currentTime = 0;
    audio.play().catch(() => undefined);
    setCurrentQuestionPlayed(currentQuestionAudioUrl);
  }, [currentQuestionAudioUrl, currentQuestionPlayed]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const handleAudioEnd = () => {
      if (stage === "interview" && !isRecording) {
        void startRecording();
      }
    };

    audio.addEventListener("ended", handleAudioEnd);
    return () => audio.removeEventListener("ended", handleAudioEnd);
  }, [stage, isRecording]);
  useEffect(() => {
    return () => {
      if (candidateAudioUrl) {
        URL.revokeObjectURL(candidateAudioUrl);
      }
      recordingSessionRef.current?.cancel().catch(() => undefined);
    };
  }, [candidateAudioUrl]);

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

  const startRecording = async () => {
    if (recordingSessionRef.current || isRecording) return;

    setRecordingError("");
    try {
      if (candidateAudioUrl) {
        URL.revokeObjectURL(candidateAudioUrl);
        setCandidateAudioUrl("");
        setCandidateAudioFile(null);
      }

      recordingSessionRef.current = await startWavRecording();
      setIsRecording(true);
    } catch (err) {
      setIsRecording(false);
      recordingSessionRef.current = null;
      setRecordingError(err instanceof Error ? err.message : "Could not start recording.");
    }
  };

  const finishRecording = async (): Promise<File | null> => {
    setRecordingError("");
    const session = recordingSessionRef.current;
    if (!session) {
      return candidateAudioFile;
    }

    try {
      const file = await session.stop();
      const url = URL.createObjectURL(file);
      setCandidateAudioFile(file);
      setCandidateAudioUrl(url);
      setIsRecording(false);
      recordingSessionRef.current = null;
      return file;
    } catch (err) {
      setIsRecording(false);
      recordingSessionRef.current = null;
      setRecordingError(err instanceof Error ? err.message : "Could not stop recording.");
      return null;
    }
  };

  const cancelRecording = async () => {
    setRecordingError("");
    await recordingSessionRef.current?.cancel().catch(() => undefined);
    recordingSessionRef.current = null;
    setIsRecording(false);
    setCandidateAudioFile(null);
    if (candidateAudioUrl) {
      URL.revokeObjectURL(candidateAudioUrl);
      setCandidateAudioUrl("");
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
      setCurrentQuestionPlayed("");
      autoRecordQuestionRef.current = "";
      setQuestionIndex(data.question_index);
      setTotalQuestions(data.total_questions);
      setTopics(data.topics ?? []);
      setAnswers([]);
      setAnswer("");
      setCandidateAudioFile(null);
      setCandidateAudioUrl("");
      setStage("interview");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start interview.");
    } finally {
      setLoading(false);
    }
  };

  const submitCandidateAnswer = async (submittedText: string, audioFile?: File | null) => {
    setLoading(true);
    try {
      const data = await submitAnswer(sessionId, submittedText, audioFile ?? null);
      setAnswers((prev) => [
        ...prev,
        {
          question: currentQuestion,
          answer: data.transcript ?? submittedText ?? "[Audio response]",
        },
      ]);
      setAnswer("");
      if (candidateAudioUrl) {
        URL.revokeObjectURL(candidateAudioUrl);
      }
      setCandidateAudioFile(null);
      setCandidateAudioUrl("");
      setRecordingError("");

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
        setCurrentQuestionPlayed("");
        autoRecordQuestionRef.current = "";
        setQuestionIndex(data.question_index ?? questionIndex + 1);
        setTotalQuestions(data.total_questions ?? totalQuestions);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit answer.");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitTextAnswer = async (event: FormEvent) => {
    event.preventDefault();
    setError("");

    const submittedText = answer.trim();
    if (!submittedText) {
      setError("Please type an answer before submitting text.");
      return;
    }

    if (isRecording) {
      await cancelRecording();
    }

    await submitCandidateAnswer(submittedText, null);
  };

  const handleSubmitAudioAnswer = async () => {
    setError("");

    const audioFile = await finishRecording();
    if (!audioFile) {
      setError("No recorded audio available to submit.");
      return;
    }

    await submitCandidateAnswer(answer.trim(), audioFile);
  };

  const resetFlow = () => {
    setStage("resume");
    setSessionId("");
    setResumeFile(null);
    setCurrentQuestion("");
    setCurrentQuestionAudioUrl("");
    setCurrentQuestionPlayed("");
    autoRecordQuestionRef.current = "";
    setQuestionIndex(0);
    setTotalQuestions(0);
    setAnswer("");
    setAnswers([]);
    setTopics([]);
    setCandidateAudioFile(null);
    setCandidateAudioUrl("");
    setIsRecording(false);
    setRecordingError("");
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

        {topics.length > 0 && stage !== "interview" && (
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
          <form onSubmit={handleSubmitTextAnswer} className="interview-panel">
            <div className="question-section">
              <h2 className="question-text">{currentQuestion}</h2>
              {currentQuestionAudioUrl && (
                <div className="audio-player-container">
                  <audio
                    ref={audioRef}
                    src={currentQuestionAudioUrl}
                    className="audio-player"
                    controls
                  />
                </div>
              )}
            </div>

            <div className="answer-section">
              <label htmlFor="answer" className="answer-label">
                Your Answer
              </label>
              <textarea
                id="answer"
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                placeholder="Type or speak your answer..."
                className="answer-input"
              />
              {isRecording && <div className="recording-indicator">Recording in progress</div>}
              
              <div className="button-group">
                <button
                  type="button"
                  onClick={handleSubmitAudioAnswer}
                  className="btn btn-audio"
                  disabled={loading || !isRecording}
                >
                  Submit Audio
                </button>
                <button
                  type="submit"
                  className="btn btn-text"
                  disabled={loading}
                >
                  Submit Text
                </button>
              </div>

              {recordingError && <p className="error">{recordingError}</p>}
              {error && <p className="error">{error}</p>}
            </div>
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
                    <li>{sanitizedFeedback || "No strengths text was parsed."}</li>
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
                <p>{feedbackSummary.depthAssessment || sanitizedFeedback || "No technical depth text was parsed."}</p>
              </article>

              <article className="result-card span-2">
                <h3>Final Verdict</h3>
                <p>{feedbackSummary.verdict || sanitizedFeedback || "No verdict text was parsed."}</p>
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

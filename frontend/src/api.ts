export type StartInterviewResponse = {
  session_id: string;
  question: string;
  question_audio_url?: string | null;
  question_index: number;
  total_questions: number;
  topics: string[];
};

export type AnswerResponse = {
  done: boolean;
  question?: string;
  question_audio_url?: string | null;
  question_index?: number;
  total_questions?: number;
  feedback?: string;
  topics?: string[];
  questions_answered?: number;
  transcript?: string;
};

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000";

export function resolveApiUrl(path?: string | null): string {
  if (!path) return "";
  if (/^https?:\/\//i.test(path)) return path;
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${API_BASE_URL}${normalizedPath}`;
}

async function parseResponse<T>(response: Response): Promise<T> {
  const contentType = response.headers.get("content-type") ?? "";
  const isJson = contentType.includes("application/json");
  const data = isJson ? await response.json() : await response.text();
  if (!response.ok) {
    if (typeof data === "string") {
      throw new Error(data || "Request failed.");
    }
    const baseError = data?.error ?? "Request failed.";
    const details = data?.details ? ` ${String(data.details)}` : "";
    throw new Error(`${baseError}${details}`.trim());
  }
  return data as T;
}

async function postJson<T>(path: string, payload: Record<string, unknown>): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  return parseResponse<T>(response);
}

export function startInterview(resumeText: string): Promise<StartInterviewResponse> {
  return postJson<StartInterviewResponse>("/api/start_interview/", {
    resume_text: resumeText,
  });
}

export async function startInterviewWithFile(file: File): Promise<StartInterviewResponse> {
  const formData = new FormData();
  formData.append("resume_file", file);

  const response = await fetch(`${API_BASE_URL}/api/start_interview/`, {
    method: "POST",
    body: formData,
  });
  return parseResponse<StartInterviewResponse>(response);
}

export async function submitAnswer(
  sessionId: string,
  answerText: string,
  answerAudioFile?: File | null
): Promise<AnswerResponse> {
  if (answerAudioFile) {
    const formData = new FormData();
    formData.append("session_id", sessionId);
    if (answerText) {
      formData.append("answer_text", answerText);
    }
    formData.append("answer_audio", answerAudioFile);

    const response = await fetch(`${API_BASE_URL}/api/answer/`, {
      method: "POST",
      body: formData,
    });
    return parseResponse<AnswerResponse>(response);
  }

  return postJson<AnswerResponse>("/api/answer/", {
    session_id: sessionId,
    answer: answerText,
  });
}

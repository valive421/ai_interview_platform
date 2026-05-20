# AI Virtual Interviewer (MVP)

A full-stack MVP that generates resume-tailored interview questions using Gemini AI.

## Stack
- Backend: Django + Django REST Framework
- Frontend: React + TypeScript + Vite
- AI: Google Gemini API
- State storage: In-memory dictionary (no persistent DB for interview sessions)

## Project Structure
- `backend/`: Django REST API
- `frontend/`: React app

## Backend API Contracts

### POST `/api/start_interview/`
Request body:
```json
{
  "resume_text": "Full resume content..."
}
```

Alternative request (multipart/form-data):
- `resume_file`: `.txt` or `.pdf` resume file

Response body:
```json
{
  "session_id": "uuid",
  "question": "First interview question",
  "question_audio_url": "/media/interview_audio/session/question_1.mp3",
  "question_index": 1,
  "total_questions": 5,
  "topics": ["Python", "Django", "REST"]
}
```

The frontend auto-plays `question_audio_url` once when each question loads and shows the text as subtitles.

### POST `/api/answer/`
Request body:
```json
{
  "session_id": "uuid",
  "answer": "Candidate answer text"
}
```

Alternative multipart/form-data request:
- `session_id`: interview session id
- `answer_text`: optional typed answer
- `answer_audio`: recorded WAV audio file

Response body (next question):
```json
{
  "done": false,
  "question": "Next question",
  "question_audio_url": "/media/interview_audio/session/question_2.mp3",
  "question_index": 2,
  "total_questions": 5,
  "transcript": "Transcribed or typed candidate answer"
}
```

Response body (finished):
```json
{
  "done": true,
  "feedback": "Strengths... Gaps and Risks... Technical Depth Assessment... Rating: X/10...",
  "topics": ["Python", "Django"],
  "questions_answered": 5,
  "transcript": "Transcribed or typed candidate answer"
}
```

## Environment Variables

### Backend (`backend/.env`)
Copy from `backend/.env.example`:
- `GEMINI_API_KEY`: Required Gemini API key
- `GEMINI_MODEL`: Gemini model name (default: `gemini-2.5-flash`)
- `DJANGO_SECRET_KEY`: Django secret key
- `DJANGO_DEBUG`: `True` or `False`
- `ALLOWED_HOSTS`: comma-separated hosts
- `FRONTEND_ORIGIN`: frontend origin for CORS

### Frontend (`frontend/.env`)
Copy from `frontend/.env.example`:
- `VITE_API_BASE_URL`: backend base URL (default: `http://localhost:8000`)

## Local Setup

### 1) Backend
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env
python manage.py migrate
python manage.py runserver
```

### 2) Frontend
```powershell
cd frontend
npm install
copy .env.example .env
npm run dev
```

Open `http://localhost:5173`.

## Notes
- No login/authentication implemented.
- No proctoring implemented.
- Interview session data is stored in-memory, so server restart clears active sessions.
- Interview generation and final feedback rely entirely on Gemini responses (no local fallback question or feedback templates).
- Resume input supports pasted text plus `.txt` and `.pdf` uploads.
- Question audio is generated in the backend as MP3 files and served from Django's `/media/` path.
- Candidate answers can be typed or recorded in-browser as WAV audio, which the backend transcribes before processing.

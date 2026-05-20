from __future__ import annotations

from dataclasses import dataclass, field
from threading import Lock
from typing import Any


@dataclass
class InterviewSession:
    session_id: str
    resume_text: str
    resume_profile: dict[str, list[str]]
    topics: list[str]
    questions: list[str]
    question_audio_urls: list[str] = field(default_factory=list)
    current_index: int = 0
    answers: list[dict[str, str]] = field(default_factory=list)


class InMemorySessionStore:
    def __init__(self) -> None:
        self._sessions: dict[str, InterviewSession] = {}
        self._lock = Lock()

    def create(self, session: InterviewSession) -> None:
        with self._lock:
            self._sessions[session.session_id] = session

    def get(self, session_id: str) -> InterviewSession | None:
        with self._lock:
            return self._sessions.get(session_id)

    def update(self, session_id: str, **kwargs: Any) -> InterviewSession | None:
        with self._lock:
            session = self._sessions.get(session_id)
            if not session:
                return None
            for key, value in kwargs.items():
                setattr(session, key, value)
            return session


session_store = InMemorySessionStore()

from __future__ import annotations

from pathlib import Path

from gtts import gTTS

from interviewer_project.settings import MEDIA_ROOT, MEDIA_URL


class VoiceGenerationError(Exception):
    pass


def generate_question_audio(session_id: str, questions: list[str]) -> list[str]:
    audio_dir = Path(MEDIA_ROOT) / "interview_audio" / session_id
    audio_dir.mkdir(parents=True, exist_ok=True)

    audio_urls: list[str] = []
    for index, question in enumerate(questions, start=1):
        audio_path = audio_dir / f"question_{index}.mp3"
        try:
            tts = gTTS(text=question, lang="en", slow=False)
            tts.save(str(audio_path))
        except Exception as exc:
            raise VoiceGenerationError(f"Failed to generate audio for question {index}.") from exc

        audio_urls.append(f"{MEDIA_URL}interview_audio/{session_id}/question_{index}.mp3")

    return audio_urls

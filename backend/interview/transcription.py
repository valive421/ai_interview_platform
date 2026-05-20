from __future__ import annotations

from io import BytesIO

import speech_recognition as sr


class AnswerTranscriptionError(Exception):
    pass


def transcribe_answer_audio(uploaded_file) -> str:
    audio_bytes = uploaded_file.read()
    if not audio_bytes:
        raise AnswerTranscriptionError("Uploaded answer audio is empty.")

    recognizer = sr.Recognizer()

    try:
        with sr.AudioFile(BytesIO(audio_bytes)) as source:
            audio_data = recognizer.record(source)
        transcript = recognizer.recognize_google(audio_data)
    except sr.UnknownValueError as exc:
        raise AnswerTranscriptionError("Could not understand the candidate audio response.") from exc
    except sr.RequestError as exc:
        raise AnswerTranscriptionError("Speech recognition service is unavailable.") from exc
    except Exception as exc:
        raise AnswerTranscriptionError("Failed to process the uploaded audio response.") from exc

    return str(transcript).strip()

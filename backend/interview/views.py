from __future__ import annotations

import uuid

from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from .gemini_client import (
    GeminiClient,
    GeminiClientError,
    build_topics_from_profile,
)
from .resume_parser import ResumeParsingError, extract_resume_text_from_upload
from .session_store import InterviewSession, session_store
from .transcription import AnswerTranscriptionError, transcribe_answer_audio
from .voice import VoiceGenerationError, generate_question_audio


@api_view(["GET"])
def health(_request):
    return Response({"status": "ok"})


@api_view(["POST"])
def start_interview(request):
    resume_text = str(request.data.get("resume_text", "")).strip()
    if not resume_text:
        uploaded_resume = request.FILES.get("resume_file")
        if uploaded_resume:
            try:
                resume_text = extract_resume_text_from_upload(uploaded_resume)
            except ResumeParsingError as exc:
                return Response(
                    {"error": str(exc)},
                    status=status.HTTP_400_BAD_REQUEST,
                )

    if not resume_text:
        return Response(
            {"error": "Provide resume_text or upload resume_file (.txt/.pdf)."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    topics: list[str] = []
    question_count = 5

    try:
        client = GeminiClient()
        profile = client.extract_resume_profile(resume_text)
        topics = build_topics_from_profile(profile)
        if not topics:
            raise GeminiClientError(
                "Gemini returned an empty profile. Please provide a more detailed resume."
            )

        questions = client.generate_questions(profile, question_count)
        if len(questions) != question_count:
            raise GeminiClientError("Unexpected number of generated questions.")
    except Exception as exc:
        return Response(
            {
                "error": "Failed to generate interview from Gemini.",
                "details": str(exc),
            },
            status=status.HTTP_502_BAD_GATEWAY,
        )

    session_id = str(uuid.uuid4())
    session = InterviewSession(
        session_id=session_id,
        resume_text=resume_text,
        resume_profile=profile,
        topics=topics,
        questions=questions,
    )

    try:
        session.question_audio_urls = generate_question_audio(session_id, questions)
    except VoiceGenerationError as exc:
        return Response(
            {
                "error": "Failed to generate question audio from Gemini text.",
                "details": str(exc),
            },
            status=status.HTTP_502_BAD_GATEWAY,
        )

    session_store.create(session)

    return Response(
        {
            "session_id": session_id,
            "question": questions[0],
            "question_audio_url": session.question_audio_urls[0] if session.question_audio_urls else None,
            "question_index": 1,
            "total_questions": len(questions),
            "topics": topics,
        }
    )


@api_view(["POST"])
def answer(request):
    session_id = str(request.data.get("session_id", "")).strip()
    candidate_answer = str(request.data.get("answer", request.data.get("answer_text", ""))).strip()
    answer_audio = request.FILES.get("answer_audio")

    if not session_id:
        return Response(
            {"error": "session_id is required."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    if not candidate_answer and answer_audio:
        try:
            candidate_answer = transcribe_answer_audio(answer_audio)
        except AnswerTranscriptionError as exc:
            return Response(
                {"error": "Failed to transcribe candidate audio.", "details": str(exc)},
                status=status.HTTP_502_BAD_GATEWAY,
            )

    if not candidate_answer:
        return Response(
            {"error": "Provide answer text or answer_audio."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    session = session_store.get(session_id)
    if not session:
        return Response(
            {"error": "Invalid session_id."},
            status=status.HTTP_404_NOT_FOUND,
        )

    if session.current_index >= len(session.questions):
        return Response(
            {"done": True, "feedback": "Interview already completed for this session."}
        )

    current_question = session.questions[session.current_index]
    session.answers.append({"question": current_question, "answer": candidate_answer})
    session.current_index += 1

    if session.current_index < len(session.questions):
        return Response(
            {
                "done": False,
                "question": session.questions[session.current_index],
                "question_audio_url": session.question_audio_urls[session.current_index]
                if session.current_index < len(session.question_audio_urls)
                else None,
                "question_index": session.current_index + 1,
                "total_questions": len(session.questions),
                "transcript": candidate_answer,
            }
        )

    try:
        feedback = GeminiClient().generate_feedback(
            session.answers,
            session.resume_profile,
            session.topics,
        )
    except Exception as exc:
        return Response(
            {
                "error": "Failed to generate final feedback from Gemini.",
                "details": str(exc),
            },
            status=status.HTTP_502_BAD_GATEWAY,
        )

    return Response(
        {
            "done": True,
            "feedback": feedback,
            "topics": session.topics,
            "questions_answered": len(session.answers),
            "transcript": candidate_answer,
        }
    )

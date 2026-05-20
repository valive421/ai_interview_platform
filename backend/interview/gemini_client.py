from __future__ import annotations

import json
import os
import re
from typing import Any

import google.generativeai as genai

from .prompts import (
    feedback_prompt,
    profile_extraction_prompt,
    question_generation_prompt,
)


class GeminiClientError(Exception):
    pass


RESUME_PROFILE_KEYS = [
    "programming_languages",
    "frameworks",
    "projects",
    "work_experience",
]

QUESTION_KEYS = [
    "project_question_1",
    "project_question_2",
    "language_question",
    "framework_question",
    "self_question",
]


class GeminiClient:
    def __init__(self) -> None:
        api_key = os.getenv("GEMINI_API_KEY")
        if not api_key:
            raise GeminiClientError("Missing GEMINI_API_KEY environment variable.")
        model_name = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")

        genai.configure(api_key=api_key)
        self._model = genai.GenerativeModel(model_name)

    def _generate_text(self, prompt: str) -> str:
        response = self._model.generate_content(prompt)
        text = getattr(response, "text", "")
        if not text:
            raise GeminiClientError("Gemini returned an empty response.")
        return text.strip()

    @staticmethod
    def _parse_json_array(text: str) -> list[str]:
        cleaned = text.strip()

        # Try raw JSON parse first.
        try:
            value = json.loads(cleaned)
            if isinstance(value, list):
                return [str(item).strip() for item in value if str(item).strip()]
        except json.JSONDecodeError:
            pass

        # Fallback: parse array embedded in markdown or prose.
        match = re.search(r"\[[\s\S]*\]", cleaned)
        if match:
            try:
                value = json.loads(match.group(0))
                if isinstance(value, list):
                    return [str(item).strip() for item in value if str(item).strip()]
            except json.JSONDecodeError:
                pass

        raise GeminiClientError("Unable to parse Gemini response as JSON array.")

    @staticmethod
    def _parse_json_object(text: str) -> dict[str, Any]:
        cleaned = text.strip()

        try:
            value = json.loads(cleaned)
            if isinstance(value, dict):
                return value
        except json.JSONDecodeError:
            pass

        match = re.search(r"\{[\s\S]*\}", cleaned)
        if match:
            try:
                value = json.loads(match.group(0))
                if isinstance(value, dict):
                    return value
            except json.JSONDecodeError:
                pass

        raise GeminiClientError("Unable to parse Gemini response as JSON object.")

    @staticmethod
    def _normalize_profile(value: dict[str, Any]) -> dict[str, list[str]]:
        profile: dict[str, list[str]] = {}
        for key in RESUME_PROFILE_KEYS:
            profile[key] = safe_extract_list(value.get(key, []))[:10]
        return profile

    @staticmethod
    def _question_has_token(question: str, candidates: list[str]) -> bool:
        q = question.lower()
        for token in candidates:
            token_clean = token.strip().lower()
            if token_clean and token_clean in q:
                return True
        return False

    def extract_resume_profile(self, resume_text: str) -> dict[str, list[str]]:
        prompt = profile_extraction_prompt(resume_text)
        response_text = self._generate_text(prompt)
        profile_raw = self._parse_json_object(response_text)
        return self._normalize_profile(profile_raw)

    def generate_questions(
        self, profile: dict[str, list[str]], question_count: int
    ) -> list[str]:
        prompt = question_generation_prompt(profile)
        response_text = self._generate_text(prompt)
        question_map_raw = self._parse_json_object(response_text)
        ordered_questions = {key: str(question_map_raw.get(key, "")).strip() for key in QUESTION_KEYS}

        if any(not value for value in ordered_questions.values()):
            raise GeminiClientError("Generated questions were missing required fields.")

        return [ordered_questions[key] for key in QUESTION_KEYS]

    def generate_feedback(
        self,
        qa_pairs: list[dict[str, str]],
        profile: dict[str, list[str]],
        topics: list[str],
    ) -> str:
        prompt = feedback_prompt(qa_pairs, profile, topics)
        return self._generate_text(prompt)


def build_topics_from_profile(profile: dict[str, list[str]]) -> list[str]:
    combined: list[str] = []
    for key in RESUME_PROFILE_KEYS:
        combined.extend(profile.get(key, []))

    seen: set[str] = set()
    deduped: list[str] = []
    for item in combined:
        if item.lower() not in seen:
            deduped.append(item)
            seen.add(item.lower())

    return deduped[:16]


def safe_extract_list(value: Any) -> list[str]:
    if not isinstance(value, list):
        return []
    return [str(item).strip() for item in value if str(item).strip()]

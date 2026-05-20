def profile_extraction_prompt(resume_text: str) -> str:
    return f"""
You are a software engineering interview assistant.
Extract resume details and return ONLY valid JSON with this exact schema:
{{
  "programming_languages": ["..."],
  "frameworks": ["..."],
  "projects": ["..."],
  "work_experience": ["..."]
}}

Rules:
- Keep each item concise.
- Projects must contain actual project names when available.
- If a section is missing, return an empty array for that key.

Resume:
{resume_text}
""".strip()


def question_generation_prompt(profile: dict[str, list[str]]) -> str:
    languages = ", ".join(profile.get("programming_languages", [])) or "Not specified"
    frameworks = ", ".join(profile.get("frameworks", [])) or "Not specified"
    projects = ", ".join(profile.get("projects", [])) or "Not specified"

    return f"""
You are a senior software engineering interviewer.
Generate a question set in this exact structure and order.

Candidate profile:
- Programming languages: {languages}
- Frameworks: {frameworks}
- Projects: {projects}

Requirements:
- Strong software engineering focus.
- Ask detailed technical questions (trade-offs, internals, performance, reliability, testing).
- The five questions must be:
    1) project question about a project from the resume
    2) another project question about a project from the resume
    3) one programming language question
    4) one framework question
    5) one about the candidate themselves, their background, or interview motivation
- Project questions must mention the exact project name.
- Do not write multiple questions inside one field.
- Return ONLY valid JSON with exactly these keys:
    {{
        "project_question_1": "...",
        "project_question_2": "...",
        "language_question": "...",
        "framework_question": "...",
        "self_question": "..."
    }}
""".strip()


def feedback_prompt(
    qa_pairs: list[dict[str, str]], profile: dict[str, list[str]], topics: list[str]
) -> str:
    topics_str = ", ".join(topics) if topics else "Software Engineering"
    projects = ", ".join(profile.get("projects", [])) or "Not specified"
    formatted_qa = "\n".join(
        [f"Q: {entry['question']}\nA: {entry['answer']}" for entry in qa_pairs]
    )
    return f"""
You are a technical interview coach.
Provide critical, balanced feedback for a software engineering interview.
Do not give only positive feedback.

Focus topics: {topics_str}
Projects referenced: {projects}

Interview transcript:
{formatted_qa}

Return exactly these sections:
1) Strengths (2-4 bullet points)
2) Gaps and Risks (2-4 bullet points, concrete and critical)
3) Technical Depth Assessment (short paragraph)
4) Rating: X/10 (single numeric rating out of 10)
5) Final Verdict (2-3 lines)
""".strip()

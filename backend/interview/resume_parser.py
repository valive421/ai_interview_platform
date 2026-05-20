from __future__ import annotations

from io import BytesIO

from pypdf import PdfReader


class ResumeParsingError(Exception):
    pass


def extract_resume_text_from_upload(file_obj) -> str:
    filename = (getattr(file_obj, "name", "") or "").lower()
    data = file_obj.read()

    if not data:
        raise ResumeParsingError("Uploaded file is empty.")

    if filename.endswith(".txt"):
        return data.decode("utf-8", errors="ignore").strip()

    if filename.endswith(".pdf"):
        reader = PdfReader(BytesIO(data))
        pages_text: list[str] = []
        for page in reader.pages:
            pages_text.append((page.extract_text() or "").strip())
        merged = "\n".join(chunk for chunk in pages_text if chunk)
        if not merged.strip():
            raise ResumeParsingError("Could not extract readable text from PDF.")
        return merged.strip()

    raise ResumeParsingError("Unsupported file type. Upload .txt or .pdf.")

from fastapi.middleware.cors import CORSMiddleware

from pydantic import BaseModel, Field
from matcher import match_resume
from fastapi import FastAPI, UploadFile, File, HTTPException
from pypdf import PdfReader
from io import BytesIO

import json
import os
from fastapi import Depends
from sqlalchemy.orm import Session
from accounts import database, optional_user, required_user, router
from database import Base, engine, SessionLocal
from models import MatchResult, SavedAnalysis

Base.metadata.create_all(bind=engine)

from sqlalchemy import text as sql_text
from sqlalchemy.exc import SQLAlchemyError

app = FastAPI(
    title="AI Resume Intelligence & Job Matching System",
    version="1.0.0",
    description="Resume parsing and job matching API"
)

app.include_router(router)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip().rstrip("/") for origin in
                   os.getenv("FRONTEND_ORIGINS", "http://localhost:5173").split(",") if origin.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health(db: Session = Depends(database)):
    try:
        db.execute(sql_text("SELECT 1"))
    except SQLAlchemyError as error:
        raise HTTPException(503, "Database unavailable") from error
    return {"status": "ok"}


@app.get("/")
def home():
    return {
        "message": "AI Resume Matcher API is running"
    }


@app.post("/upload-resume")
async def upload_resume(file: UploadFile = File(...)):
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(
            status_code=400,
            detail="Please upload a PDF resume."
        )

    try:
        limit = 5 * 1024 * 1024
        content = await file.read(limit + 1)
        if len(content) > limit:
            raise HTTPException(413, "PDF exceeds 5 MiB.")

        if not content:
            raise HTTPException(
                status_code=400,
                detail="The uploaded file is empty."
            )

        reader = PdfReader(BytesIO(content))

        if reader.is_encrypted:
            raise HTTPException(
                status_code=400,
                detail="Password-protected PDFs are not supported."
            )

        text = "\n".join(
            page.extract_text() or "" for page in reader.pages
        ).strip()

        if not text:
            raise HTTPException(
                status_code=400,
                detail="No extractable text found in this PDF."
            )

        return {
            "filename": file.filename,
            "pages": len(reader.pages),
            "extracted_text": text
        }

    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(400, "Could not read this PDF.") from error
        
    finally:
        await file.close()


class MatchRequest(BaseModel):
    resume_text: str = Field(min_length=1, max_length=16000)
    job_description: str = Field(min_length=1, max_length=16000)

    revision_text: str | None = Field(default=None, min_length=1, max_length=16000)
    resume_name: str = Field(default="Resume", max_length=255)
    revision_name: str = Field(default="Revised resume", max_length=255)
    job_name: str = Field(default="Job description", max_length=255)


@app.post("/match-resume")
def match_resume_endpoint(request: MatchRequest, user_id=Depends(optional_user), db: Session = Depends(database)):
    try:
        result = match_resume(request.resume_text, request.job_description)
        result.update(resume_name=request.resume_name, job_name=request.job_name)
        if request.revision_text is not None:
            revision = match_resume(request.revision_text, request.job_description)
            revision["resume_name"] = request.revision_name
            result["revision"] = revision
    except ValueError as error:
        raise HTTPException(400, str(error))
    record = MatchResult(resume_text=request.resume_text, job_description=request.job_description,
                         match_score=result["match_score"], matched_skills=json.dumps(result["matched_skills"]),
                         missing_skills=json.dumps(result["missing_skills"]))
    db.add(record)
    db.flush()
    result["id"] = record.id
    if user_id is not None:
        db.add(SavedAnalysis(id=record.id, user_id=user_id,
                             title=f"{request.resume_name} / {request.job_name}"[:200],
                             report=json.dumps(result, ensure_ascii=False)))
    db.commit()
    return result


@app.get("/history")
def list_history(user_id=Depends(required_user), db: Session = Depends(database)):
    rows = db.query(SavedAnalysis.id, SavedAnalysis.title).filter_by(user_id=user_id).order_by(SavedAnalysis.id.desc())
    return [{"id": row.id, "title": row.title} for row in rows]


def owned_report(record_id, user_id, db):
    report = db.query(SavedAnalysis).filter_by(id=record_id, user_id=user_id).first()
    if report is None:
        raise HTTPException(404, "Analysis not found.")
    return report


@app.get("/history/{record_id}")
def get_history(record_id: int, user_id=Depends(required_user), db: Session = Depends(database)):
    return json.loads(owned_report(record_id, user_id, db).report)


@app.delete("/history/{record_id}", status_code=204)
def delete_history(record_id: int, user_id=Depends(required_user), db: Session = Depends(database)):
    db.delete(owned_report(record_id, user_id, db))
    db.flush()
    db.query(MatchResult).filter_by(id=record_id).delete()
    db.commit()

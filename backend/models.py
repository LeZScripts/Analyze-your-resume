
from sqlalchemy import Column, Integer, Text, Float
from database import Base


class MatchResult(Base):
    __tablename__ = "match_results"

    id = Column(Integer, primary_key=True, index=True)
    resume_text = Column(Text, nullable=False)
    job_description = Column(Text, nullable=False)
    match_score = Column(Float, nullable=False)
    matched_skills = Column(Text, nullable=False)
    missing_skills = Column(Text, nullable=False)


from sqlalchemy import DateTime, ForeignKey, String
from sqlalchemy.dialects.mysql import MEDIUMTEXT


class Account(Base):
    __tablename__ = "matcher_accounts"

    id = Column(Integer, primary_key=True)
    username = Column(String(64), unique=True, nullable=False)
    password_hash = Column(String(200), nullable=False)


class LoginSession(Base):
    __tablename__ = "matcher_sessions"

    digest = Column(String(64), primary_key=True)
    user_id = Column(Integer, ForeignKey("matcher_accounts.id"), nullable=False)
    expires = Column(DateTime, nullable=False)


class SavedAnalysis(Base):
    __tablename__ = "matcher_history"

    id = Column(Integer, ForeignKey("match_results.id"), primary_key=True)
    user_id = Column(Integer, ForeignKey("matcher_accounts.id"), nullable=False, index=True)
    title = Column(String(200), nullable=False)
    report = Column(Text().with_variant(MEDIUMTEXT(), "mysql"), nullable=False)

import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from database import SessionLocal
from models import Account, LoginSession

router = APIRouter(prefix="/account")
bearer = HTTPBearer(auto_error=False)


def database():
    with SessionLocal() as session:
        yield session


def now():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def optional_user(credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
                  db: Session = Depends(database)):
    if credentials is None:
        return None
    session = db.get(LoginSession, digest(credentials.credentials))
    if session is None or session.expires <= now():
        raise HTTPException(401, "Your session expired. Sign in again.")
    return session.user_id


def required_user(user_id=Depends(optional_user)):
    if user_id is None:
        raise HTTPException(401, "Sign in to access history.")
    return user_id


class Credentials(BaseModel):
    username: str = Field(min_length=3, max_length=64, pattern=r"^[A-Za-z0-9_.-]+$")
    password: str = Field(min_length=8, max_length=128)


def hash_password(password, salt):
    return hashlib.scrypt(password.encode(), salt=salt, n=2**15, r=8, p=1, maxmem=64*1024*1024).hex()


def start_session(user, db):
    token = secrets.token_urlsafe(32)
    db.add(LoginSession(digest=digest(token), user_id=user.id, expires=now() + timedelta(days=1)))
    db.commit()
    return {"username": user.username, "token": token}


@router.post("/register", status_code=201)
def register(body: Credentials, db: Session = Depends(database)):
    salt = secrets.token_bytes(16)
    user = Account(username=body.username.lower(), password_hash=salt.hex() + "." + hash_password(body.password, salt))
    db.add(user)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "That username is already taken.")
    return start_session(user, db)


@router.post("/login")
def login(body: Credentials, db: Session = Depends(database)):
    user = db.query(Account).filter_by(username=body.username.lower()).first()
    salt, stored = user.password_hash.split(".") if user else ("00" * 16, "")
    if not hmac.compare_digest(hash_password(body.password, bytes.fromhex(salt)), stored):
        raise HTTPException(401, "Incorrect username or password.")
    return start_session(user, db)


@router.post("/logout", status_code=204)
def logout(credentials: HTTPAuthorizationCredentials = Depends(bearer), db: Session = Depends(database)):
    if credentials:
        db.query(LoginSession).filter_by(digest=digest(credentials.credentials)).delete()
        db.commit()

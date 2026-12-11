import hashlib
import hmac
import os
import re
import secrets
from datetime import datetime, timedelta
from typing import Optional

from fastapi import Depends, HTTPException, Request
from sqlalchemy.orm import Session

from .database import get_db
from .models import User, Session as SessionModel

PBKDF2_ITERATIONS = 100_000
SESSION_TTL_DAYS = 30


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, PBKDF2_ITERATIONS)
    return f"pbkdf2${PBKDF2_ITERATIONS}${salt.hex()}${dk.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        algo, iter_str, salt_hex, hash_hex = stored.split("$")
        if algo != "pbkdf2":
            return False
        iterations = int(iter_str)
        dk = hashlib.pbkdf2_hmac(
            "sha256", password.encode(), bytes.fromhex(salt_hex), iterations
        )
        return hmac.compare_digest(dk.hex(), hash_hex)
    except Exception:
        return False


def validate_username(username: str) -> Optional[str]:
    u = (username or "").strip()
    if len(u) < 3 or len(u) > 32:
        return "用户名长度需为 3–32 个字符"
    if not re.match(r"^[a-zA-Z0-9_\u4e00-\u9fa5]+$", u):
        return "用户名只能包含字母、数字、下划线或中文"
    return None


def validate_password(password: str) -> Optional[str]:
    p = password or ""
    if len(p) < 6:
        return "密码至少 6 位"
    if len(p) > 128:
        return "密码过长"
    return None


def create_session(db: Session, user_id: str) -> str:
    token = secrets.token_urlsafe(32)
    expires = datetime.utcnow() + timedelta(days=SESSION_TTL_DAYS)
    db.add(SessionModel(token=token, user_id=user_id, expires_at=expires))
    db.commit()
    return token


def destroy_session(db: Session, token: str) -> None:
    if not token:
        return
    db.query(SessionModel).filter(SessionModel.token == token).delete()
    db.commit()


def destroy_user_sessions(db: Session, user_id: str) -> None:
    db.query(SessionModel).filter(SessionModel.user_id == user_id).delete()
    db.commit()


def extract_token(request: Request) -> Optional[str]:
    auth = request.headers.get("Authorization") or ""
    if auth.startswith("Bearer "):
        return auth[7:].strip()
    cookie = request.headers.get("Cookie") or ""
    m = re.search(r"(?:^|;\s*)aicogni_token=([^;]+)", cookie)
    if m:
        return m.group(1)
    return request.query_params.get("token")


def get_current_user_optional(
    request: Request, db: Session
) -> Optional[User]:
    token = extract_token(request)
    if not token:
        return None
    now = datetime.utcnow()
    row = (
        db.query(SessionModel, User)
        .join(User, User.id == SessionModel.user_id)
        .filter(SessionModel.token == token, SessionModel.expires_at > now)
        .first()
    )
    if not row:
        return None
    return row[1]


def get_current_user_optional_dep(
    request: Request, db: Session = Depends(get_db)
) -> Optional[User]:
    return get_current_user_optional(request, db)


def get_current_user(
    user: Optional[User] = Depends(get_current_user_optional_dep),
) -> User:
    if not user:
        raise HTTPException(401, "未登录")
    return user


def require_admin(user: User = Depends(get_current_user)) -> User:
    if user.role != "admin":
        raise HTTPException(403, "需要管理员权限")
    return user


def user_to_out(u: User) -> dict:
    return {
        "id": u.id,
        "username": u.username,
        "email": u.email or "",
        "role": u.role,
        "created_at": u.created_at.isoformat() if u.created_at else None,
    }

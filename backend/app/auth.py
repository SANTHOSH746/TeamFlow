import hashlib
import logging
import secrets
from collections import defaultdict, deque
from datetime import timedelta
from threading import Lock
from time import monotonic
from typing import Annotated

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select, update

from .core import DB, now, settings
from .models import RefreshToken, User
from .repositories import record
from .schemas import Credentials, Named, Registration

router = APIRouter()
passwords = PasswordHasher()
dummy_hash = passwords.hash(secrets.token_hex(32))
bearer = HTTPBearer(auto_error=False)
cookie_path = "/api/v1/auth"
attempts = defaultdict(deque)
rate_lock = Lock()


def rate_limit(request: Request):
    host = request.client.host if request.client else "unknown"
    current = monotonic()
    with rate_lock:
        for key, entries in list(attempts.items()):
            while entries and entries[0] <= current - 60:
                entries.popleft()
            if not entries:
                del attempts[key]
        entries = attempts[host]
        if len(entries) >= 30:
            raise HTTPException(429, "Try again in one minute.")
        entries.append(current)


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def csrf(request):
    if request.headers.get("origin") != settings.app_origin or request.headers.get("x-teamflow-csrf") != "1":
        raise HTTPException(403, "Invalid request origin.")


def public_user(user):
    return record(user, "password_hash")


def permitted_account(user):
    return user is not None and (not settings.secure or not user.email.endswith("@teamflow.test"))


def authenticated(db: DB, token: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]):
    if not token:
        raise HTTPException(401, "Sign in to continue.", headers={"WWW-Authenticate": "Bearer"})
    try:
        payload = jwt.decode(
            token.credentials,
            settings.jwt_secret,
            algorithms=["HS256"],
            issuer="teamflow",
            options={"require": ["exp", "sub", "iss"]},
        )
        user = db.get(User, int(payload["sub"]))
    except (jwt.PyJWTError, ValueError):
        user = None
    if not permitted_account(user):
        raise HTTPException(401, "Session expired.", headers={"WWW-Authenticate": "Bearer"})
    return user


CurrentUser = Annotated[User, Depends(authenticated)]


def grant(db, response, user, family=None, expiration=None):
    raw = secrets.token_urlsafe(48)
    expiration = expiration or now() + timedelta(days=14)
    db.add(
        RefreshToken(
            user_id=user.id, digest=digest(raw), family=family or secrets.token_hex(24), expires_at=expiration
        )
    )
    response.set_cookie(
        "tf_refresh",
        raw,
        max_age=max(0, int((expiration - now()).total_seconds())),
        httponly=True,
        secure=settings.secure,
        samesite="strict",
        path=cookie_path,
    )
    payload = {"sub": str(user.id), "exp": now() + timedelta(minutes=10), "iss": "teamflow"}
    return {
        "access_token": jwt.encode(payload, settings.jwt_secret, algorithm="HS256"),
        "user": public_user(user),
    }


@router.post("/auth/register", status_code=201, dependencies=[Depends(rate_limit)])
def register(data: Registration, db: DB, response: Response):
    if settings.secure and data.email.endswith("@teamflow.test"):
        raise HTTPException(400, "This email domain is reserved for development.")
    user = User(name=data.name, email=data.email, password_hash=passwords.hash(data.password))
    db.add(user)
    db.flush()
    return grant(db, response, user)


@router.post("/auth/login", dependencies=[Depends(rate_limit)])
def login(data: Credentials, db: DB, response: Response):
    user = db.scalar(select(User).filter_by(email=data.email))
    try:
        passwords.verify(user.password_hash if user else dummy_hash, data.password)
    except VerifyMismatchError:
        raise HTTPException(401, "Invalid email or password.") from None
    if not permitted_account(user):
        raise HTTPException(401, "Invalid email or password.")
    return grant(db, response, user)


def stored_token(db, request):
    raw = request.cookies.get("tf_refresh")
    if raw:
        # Serialize refresh, replay handling and logout across the entire token family.
        family = db.scalar(select(RefreshToken.family).filter_by(digest=digest(raw)))
        if family:
            root = select(RefreshToken.id).filter_by(family=family).order_by(RefreshToken.id).limit(1)
            db.execute(root.with_for_update()).scalar_one()
            return db.scalar(select(RefreshToken).filter_by(digest=digest(raw)))


@router.post("/auth/refresh", dependencies=[Depends(rate_limit)])
def refresh(db: DB, request: Request, response: Response):
    csrf(request)
    token = stored_token(db, request)
    if not token or token.expires_at <= now():
        raise HTTPException(401, "Session expired.")
    if token.revoked:
        db.execute(update(RefreshToken).where(RefreshToken.family == token.family).values(revoked=True))
        logging.getLogger("teamflow").warning("refresh_token_replay user=%s", token.user_id)
        response.status_code = 401
        response.delete_cookie(
            "tf_refresh", path=cookie_path, secure=settings.secure, httponly=True, samesite="strict"
        )
        return {"detail": "Session expired."}
    user = db.get(User, token.user_id)
    if not permitted_account(user):
        raise HTTPException(401, "Session expired.")
    token.revoked = True
    return grant(db, response, user, token.family, token.expires_at)


@router.post("/auth/logout", status_code=204)
def logout(db: DB, request: Request, response: Response):
    csrf(request)
    token = stored_token(db, request)
    if token:
        db.execute(update(RefreshToken).where(RefreshToken.family == token.family).values(revoked=True))
    response.delete_cookie(
        "tf_refresh", path=cookie_path, secure=settings.secure, httponly=True, samesite="strict"
    )


@router.get("/users/me")
def me(user: CurrentUser):
    return public_user(user)


@router.patch("/users/me")
def edit_me(data: Named, user: CurrentUser, db: DB):
    user.name = data.name
    db.flush()
    return public_user(user)

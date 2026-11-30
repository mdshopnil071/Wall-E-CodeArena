from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.security import create_access_token, hash_password, verify_password
from app.models.user import AccountStatus, User, UserProfile, UserRole
from app.schemas.auth import (
    AuthUserResponse,
    ChangePasswordRequest,
    LoginRequest,
    RegisterRequest,
    TokenResponse,
)


def _auth_user_response(user: User) -> AuthUserResponse:
    return AuthUserResponse(
        id=user.id,
        full_name=user.full_name,
        username=user.username,
        email=user.email,
        role=user.role,
        status=user.status,
        is_active=user.is_active,
        created_at=user.created_at,
        last_login_at=user.last_login_at,
        avatar_url=user.profile.avatar_url if user.profile else None,
    )


def register_user(db: Session, payload: RegisterRequest) -> TokenResponse:
    duplicate = db.scalar(
        select(User.id).where(
            or_(User.username == payload.username, User.email == str(payload.email).lower())
        )
    )
    if duplicate:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="That username or email is already registered.",
        )

    user = User(
        full_name=payload.full_name,
        username=payload.username,
        email=str(payload.email).lower(),
        password_hash=hash_password(payload.password),
        role=UserRole.LEARNER.value,
        status=AccountStatus.ACTIVE.value,
        is_active=True,
    )
    user.profile = UserProfile()
    db.add(user)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        # Covers a concurrent registration after the pre-insert uniqueness check.
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="That username or email is already registered.",
        ) from exc
    db.refresh(user)
    return _issue_token(user)


def authenticate_user(db: Session, payload: LoginRequest) -> TokenResponse:
    user = db.scalar(
        select(User).where(
            or_(User.username == payload.identifier, User.email == payload.identifier)
        )
    )
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username/email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if not user.is_active or user.status != AccountStatus.ACTIVE.value:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account is inactive or suspended.",
        )

    user.last_login_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(user)
    return _issue_token(user)


def change_user_password(
    db: Session, user: User, payload: ChangePasswordRequest
) -> None:
    if not verify_password(payload.current_password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )
    user.password_hash = hash_password(payload.new_password)
    db.commit()


def _issue_token(user: User) -> TokenResponse:
    token, expires_at = create_access_token(str(user.id), user.role)
    return TokenResponse(
        access_token=token,
        expires_at=expires_at,
        user=_auth_user_response(user),
    )

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models.user import User
from app.schemas.user import UserProfileResponse, UserProfileUpdateRequest
from app.services.profiles import get_profile, update_profile

router = APIRouter(prefix="/profiles", tags=["profiles"])


@router.get("/me", response_model=UserProfileResponse)
def own_profile(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserProfileResponse:
    return get_profile(db, current_user.id)


@router.patch("/me", response_model=UserProfileResponse)
def edit_own_profile(
    payload: UserProfileUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserProfileResponse:
    return update_profile(db, current_user, payload)


@router.get("/{username}", response_model=UserProfileResponse)
def public_profile(username: str, db: Session = Depends(get_db)) -> UserProfileResponse:
    user = db.scalar(select(User).where(User.username == username.strip().lower()))
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Profile not found.")
    return get_profile(db, user.id, public_only=True)

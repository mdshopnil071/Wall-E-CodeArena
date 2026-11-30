from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user_optional
from app.models.user import User
from app.schemas.leaderboard import LeaderboardResponse
from app.services.leaderboards import get_leaderboard

router = APIRouter(prefix="/leaderboards", tags=["leaderboards"])


@router.get("", response_model=LeaderboardResponse)
def leaderboard(
    scope: Literal["global", "weekly", "monthly"] = "global",
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_current_user_optional),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=100),
) -> LeaderboardResponse:
    return get_leaderboard(
        db,
        scope=scope,
        page=page,
        page_size=page_size,
        current_user_id=current_user.id if current_user else None,
    )


@router.get("/contests/{contest_id}", response_model=LeaderboardResponse)
def contest_leaderboard(
    contest_id: UUID,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_current_user_optional),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=100),
) -> LeaderboardResponse:
    return get_leaderboard(
        db,
        scope="contest",
        contest_id=contest_id,
        page=page,
        page_size=page_size,
        current_user_id=current_user.id if current_user else None,
    )

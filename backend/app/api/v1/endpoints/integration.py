from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import verify_internal_integration
from app.schemas.integration import (
    ActiveContestStatusResponse,
    TrustedSubmissionScoreCreate,
    TrustedSubmissionScoreResponse,
)
from app.services.integrations import check_active_contests, record_trusted_score
from app.services.leaderboards import invalidate_leaderboard_cache

router = APIRouter(
    prefix="/integration",
    tags=["trusted integrations"],
    dependencies=[Depends(verify_internal_integration)],
)


@router.post("/submission-scores", response_model=TrustedSubmissionScoreResponse)
def submission_score(payload: TrustedSubmissionScoreCreate, db: Session = Depends(get_db)) -> TrustedSubmissionScoreResponse:
    response = record_trusted_score(db, payload)
    if not response.duplicate and payload.verdict == "ACCEPTED":
        invalidate_leaderboard_cache(payload.contest_id)
    return response


@router.get("/users/{user_id}/active-contest", response_model=ActiveContestStatusResponse)
def active_contest(user_id: UUID, db: Session = Depends(get_db)) -> ActiveContestStatusResponse:
    return check_active_contests(db, user_id)

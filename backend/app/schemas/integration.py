from datetime import datetime, timezone
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator


class TrustedSubmissionScoreCreate(BaseModel):
    """
    Contract payload for Person A's judging/evaluation service to submit authoritative
    execution results into Person B's scoring & leaderboard ledger.
    """

    external_submission_id: UUID
    user_id: UUID
    problem_id: UUID
    problem_title: str | None = Field(default=None, max_length=200)
    contest_id: UUID | None = None
    verdict: Literal[
        "ACCEPTED",
        "WRONG_ANSWER",
        "TIME_LIMIT_EXCEEDED",
        "MEMORY_LIMIT_EXCEEDED",
        "RUNTIME_ERROR",
        "COMPILATION_ERROR",
    ]
    score_awarded: int = Field(default=0, ge=0, le=100000)
    penalty_seconds: int = Field(default=0, ge=0)
    execution_time_ms: int | None = Field(default=None, ge=0)
    memory_kb: int | None = Field(default=None, ge=0)
    language: str | None = Field(default=None, max_length=40)
    difficulty: Literal["easy", "medium", "hard"] | None = None
    is_first_solve_for_problem: bool = False
    submitted_at: datetime

    @field_validator("submitted_at")
    @classmethod
    def ensure_utc(cls, value: datetime) -> datetime:
        if value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc)


class TrustedSubmissionScoreResponse(BaseModel):
    recorded: bool
    duplicate: bool = False
    id: UUID
    external_submission_id: UUID
    user_id: UUID
    contest_id: UUID | None = None
    verdict: str
    score_awarded: int


class ActiveContestStatusResponse(BaseModel):
    """
    Used by Person A's AI Mentor backend service to enforce competition-mode AI restrictions.
    """

    user_id: UUID
    in_active_contest: bool
    active_contest_ids: list[UUID] = []
    ai_problem_assistance_allowed: bool
    checked_at: datetime

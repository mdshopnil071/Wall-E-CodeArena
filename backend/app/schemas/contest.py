from datetime import datetime, timezone
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator, model_validator


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


class ContestCreateRequest(BaseModel):
    title: str = Field(..., min_length=3, max_length=200)
    slug: str | None = Field(default=None, min_length=3, max_length=160)
    short_description: str = Field(..., min_length=5, max_length=500)
    description: str = Field(..., min_length=10, max_length=10000)
    rules: str = Field(..., min_length=5, max_length=10000)
    scoring_type: Literal["standard_icpc", "ioi_points", "time_bonus"] = "standard_icpc"
    scoring_config: dict[str, Any] | None = None
    start_time: datetime
    end_time: datetime
    registration_deadline: datetime
    max_participants: int | None = Field(default=None, ge=1, le=100000)
    allow_late_registration: bool = False
    allow_registration_cancel: bool = True
    is_published: bool = False

    @field_validator("start_time", "end_time", "registration_deadline")
    @classmethod
    def normalize_utc(cls, value: datetime) -> datetime:
        return _ensure_utc(value)

    @model_validator(mode="after")
    def validate_schedule(self) -> "ContestCreateRequest":
        if self.end_time <= self.start_time:
            raise ValueError("Contest end time must be strictly after start time.")
        if self.registration_deadline > self.end_time:
            raise ValueError("Registration deadline cannot be after the contest ends.")
        if not self.allow_late_registration and self.registration_deadline > self.start_time:
            raise ValueError(
                "Registration deadline must be on or before start time unless late registration is enabled."
            )
        return self


class ContestUpdateRequest(BaseModel):
    title: str | None = Field(default=None, min_length=3, max_length=200)
    short_description: str | None = Field(default=None, min_length=5, max_length=500)
    description: str | None = Field(default=None, min_length=10, max_length=10000)
    rules: str | None = Field(default=None, min_length=5, max_length=10000)
    scoring_type: Literal["standard_icpc", "ioi_points", "time_bonus"] | None = None
    scoring_config: dict[str, Any] | None = None
    start_time: datetime | None = None
    end_time: datetime | None = None
    registration_deadline: datetime | None = None
    max_participants: int | None = Field(default=None, ge=1, le=100000)
    allow_late_registration: bool | None = None
    allow_registration_cancel: bool | None = None

    @field_validator("start_time", "end_time", "registration_deadline")
    @classmethod
    def normalize_optional_utc(cls, value: datetime | None) -> datetime | None:
        return _ensure_utc(value) if value is not None else None


class ContestCancelRequest(BaseModel):
    reason: str = Field(..., min_length=3, max_length=500)


class ContestSummaryResponse(BaseModel):
    id: UUID
    slug: str
    title: str
    short_description: str
    scoring_type: str
    start_time: datetime
    end_time: datetime
    registration_deadline: datetime
    duration_minutes: int
    max_participants: int | None = None
    participant_count: int = 0
    is_published: bool
    is_cancelled: bool
    status: str
    registration_status: str | None = None
    can_register: bool = False
    allow_late_registration: bool
    allow_registration_cancel: bool
    created_at: datetime


class ContestDetailResponse(ContestSummaryResponse):
    description: str
    rules: str
    scoring_config: dict[str, Any] | None = None
    cancelled_reason: str | None = None
    server_time: datetime
    problem_ids: list[UUID] = []


class ContestProblemResponse(BaseModel):
    contest_id: UUID
    problem_id: UUID
    message: str


class ContestListResponse(BaseModel):
    items: list[ContestSummaryResponse]
    total: int
    page: int
    page_size: int
    total_pages: int
    server_time: datetime


class ContestParticipantItem(BaseModel):
    id: UUID
    user_id: UUID
    username: str
    full_name: str
    avatar_url: str | None = None
    status: str
    score: int
    problems_solved: int
    total_penalty_seconds: int
    final_rank: int | None = None
    registered_at: datetime


class ContestParticipantListResponse(BaseModel):
    contest_id: UUID
    contest_title: str
    items: list[ContestParticipantItem]
    total: int
    page: int
    page_size: int
    total_pages: int


class ContestRegistrationResponse(BaseModel):
    contest_id: UUID
    user_id: UUID
    status: str
    registered_at: datetime
    cancelled_at: datetime | None = None
    message: str

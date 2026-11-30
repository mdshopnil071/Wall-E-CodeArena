from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, HttpUrl, field_validator


class UserProfileUpdateRequest(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    avatar_url: str | None = Field(default=None, max_length=500)
    headline: str | None = Field(default=None, max_length=160)
    bio: str | None = Field(default=None, max_length=1000)
    location: str | None = Field(default=None, max_length=120)
    country_code: str | None = Field(default=None, max_length=8)
    github_url: str | None = Field(default=None, max_length=255)
    website_url: str | None = Field(default=None, max_length=255)
    is_public: bool | None = None

    @field_validator("full_name")
    @classmethod
    def validate_full_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = " ".join(value.strip().split())
        if len(cleaned) < 2:
            raise ValueError("Full name must be at least 2 characters.")
        return cleaned

    @field_validator("country_code")
    @classmethod
    def clean_country_code(cls, value: str | None) -> str | None:
        if value is None or not value.strip():
            return None
        return value.strip().upper()

    @field_validator("avatar_url", "github_url", "website_url")
    @classmethod
    def validate_optional_url(cls, value: str | None) -> str | None:
        if value is None or not value.strip():
            return None
        cleaned = value.strip()
        if not (cleaned.startswith("http://") or cleaned.startswith("https://")):
            raise ValueError("URL must start with http:// or https://")
        return cleaned


class AchievementItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    code: str
    title: str
    description: str
    category: str
    icon: str
    points: int
    unlocked: bool = False
    unlocked_at: datetime | None = None


class CodingStatsResponse(BaseModel):
    total_problems_solved: int = 0
    easy_solved: int = 0
    medium_solved: int = 0
    hard_solved: int = 0
    total_submissions: int = 0
    accepted_submissions: int = 0
    acceptance_rate: float = 0.0
    rating: int = 1200
    peak_rating: int = 1200
    current_streak: int = 0
    longest_streak: int = 0
    contests_participated: int = 0
    contest_wins: int = 0
    global_rank: int | None = None
    integration_note: str = "Statistics reflect verified backend & judging records."


class ContestHistoryItem(BaseModel):
    contest_id: UUID
    slug: str
    title: str
    status: str
    registration_status: str
    start_time: datetime
    end_time: datetime
    score: int
    problems_solved: int
    final_rank: int | None = None
    registered_at: datetime


class ActivityHistoryItem(BaseModel):
    id: UUID
    problem_id: UUID
    problem_title: str | None = None
    verdict: str
    language: str | None = None
    execution_time_ms: int | None = None
    memory_kb: int | None = None
    score_awarded: int = 0
    submitted_at: datetime


class UserProfileResponse(BaseModel):
    user_id: UUID
    full_name: str
    username: str
    email: str | None = None
    role: str
    status: str
    avatar_url: str | None = None
    headline: str | None = None
    bio: str | None = None
    location: str | None = None
    country_code: str | None = None
    github_url: str | None = None
    website_url: str | None = None
    is_public: bool
    member_since: datetime
    stats: CodingStatsResponse
    achievements: list[AchievementItem] = []
    contest_history: list[ContestHistoryItem] = []
    recent_activity: list[ActivityHistoryItem] = []

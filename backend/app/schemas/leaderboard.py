from datetime import datetime
from uuid import UUID

from pydantic import BaseModel


class LeaderboardEntry(BaseModel):
    rank: int
    user_id: UUID
    username: str
    full_name: str
    avatar_url: str | None = None
    headline: str | None = None
    country_code: str | None = None
    rating: int
    total_score: int
    problems_solved: int
    contest_wins: int = 0
    current_streak: int = 0
    accepted_submissions: int = 0
    total_penalty_seconds: int = 0
    last_accepted_at: datetime | None = None
    is_current_user: bool = False


class LeaderboardResponse(BaseModel):
    scope: str  # global | weekly | monthly | contest
    contest_id: UUID | None = None
    contest_title: str | None = None
    items: list[LeaderboardEntry]
    current_user_entry: LeaderboardEntry | None = None
    total: int
    page: int
    page_size: int
    total_pages: int
    generated_at: datetime

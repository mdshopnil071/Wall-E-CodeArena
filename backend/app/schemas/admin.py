from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class AdminUserSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    full_name: str
    username: str
    email: str
    role: str
    status: str
    is_active: bool
    last_login_at: datetime | None = None
    created_at: datetime
    rating: int = 1200
    problems_solved_count: int = 0
    contests_participated: int = 0


class AdminUserDetail(AdminUserSummary):
    avatar_url: str | None = None
    headline: str | None = None
    bio: str | None = None
    location: str | None = None
    country_code: str | None = None
    github_url: str | None = None
    website_url: str | None = None
    is_public: bool = True
    current_streak: int = 0
    longest_streak: int = 0
    total_submissions_count: int = 0
    accepted_submissions_count: int = 0
    contest_wins_count: int = 0


class AdminUserListResponse(BaseModel):
    items: list[AdminUserSummary]
    total: int
    page: int
    page_size: int
    total_pages: int


class AdminUserStatusUpdateRequest(BaseModel):
    status: Literal["active", "inactive", "suspended"] | None = None
    is_active: bool | None = None
    role: Literal["learner", "admin"] | None = None
    reason: str | None = Field(default=None, max_length=300)


class AuditLogItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    actor_user_id: UUID | None = None
    actor_username: str | None = None
    action: str
    target_type: str
    target_id: str | None = None
    details: dict | None = None
    ip_address: str | None = None
    created_at: datetime


class AuditLogListResponse(BaseModel):
    items: list[AuditLogItem]
    total: int
    page: int
    page_size: int
    total_pages: int


class AdminDashboardStatsResponse(BaseModel):
    total_users: int
    active_users: int
    inactive_users: int
    suspended_users: int
    total_contests: int
    draft_contests: int
    upcoming_contests: int
    ongoing_contests: int
    completed_contests: int
    cancelled_contests: int
    total_registrations: int
    recent_activity: list[AuditLogItem]

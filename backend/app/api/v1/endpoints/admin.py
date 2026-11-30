from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import require_admin
from app.models.user import User
from app.schemas.admin import (
    AdminDashboardStatsResponse,
    AdminUserDetail,
    AdminUserListResponse,
    AdminUserStatusUpdateRequest,
    AuditLogListResponse,
)
from app.services.admin import (
    dashboard_summary,
    get_user_detail,
    list_audit_logs,
    list_users,
    update_user_access,
)

router = APIRouter(prefix="/admin", tags=["admin"], dependencies=[Depends(require_admin)])


@router.get("/dashboard", response_model=AdminDashboardStatsResponse)
def dashboard(
    db: Session = Depends(get_db),
    recent_limit: int = Query(default=10, ge=1, le=50),
) -> AdminDashboardStatsResponse:
    return dashboard_summary(db, recent_limit)


@router.get("/users", response_model=AdminUserListResponse)
def users(
    db: Session = Depends(get_db),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    search: str | None = Query(default=None, max_length=160),
    role: str | None = Query(default=None, pattern="^(learner|admin)$"),
    status: str | None = Query(default=None, pattern="^(active|inactive|suspended)$"),
) -> AdminUserListResponse:
    return list_users(db, page, page_size, search, role, status)


@router.get("/users/{user_id}", response_model=AdminUserDetail)
def user_detail(user_id: UUID, db: Session = Depends(get_db)) -> AdminUserDetail:
    return get_user_detail(db, user_id)


@router.patch("/users/{user_id}/access", response_model=AdminUserDetail)
def update_access(
    user_id: UUID,
    payload: AdminUserStatusUpdateRequest,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_admin),
) -> AdminUserDetail:
    return update_user_access(
        db,
        actor,
        user_id,
        payload,
        request.client.host if request.client else None,
    )


@router.get("/audit-logs", response_model=AuditLogListResponse)
def audit_logs(
    db: Session = Depends(get_db),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
) -> AuditLogListResponse:
    return list_audit_logs(db, page, page_size)

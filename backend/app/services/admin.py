from math import ceil
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.models.audit_log import AuditLog
from app.models.contest import Contest, ContestParticipant
from app.models.user import AccountStatus, User, UserProfile, UserRole
from app.schemas.admin import (
    AdminDashboardStatsResponse,
    AdminUserDetail,
    AdminUserListResponse,
    AdminUserStatusUpdateRequest,
    AdminUserSummary,
    AuditLogItem,
    AuditLogListResponse,
)


def _count(db: Session, statement) -> int:
    return int(db.scalar(statement) or 0)


def _audit_item(db: Session, row: AuditLog) -> AuditLogItem:
    actor_username = db.scalar(select(User.username).where(User.id == row.actor_user_id)) if row.actor_user_id else None
    return AuditLogItem(
        id=row.id,
        actor_user_id=row.actor_user_id,
        actor_username=actor_username,
        action=row.action,
        target_type=row.target_type,
        target_id=row.target_id,
        details=row.details,
        ip_address=row.ip_address,
        created_at=row.created_at,
    )


def dashboard_summary(db: Session, recent_limit: int = 10) -> AdminDashboardStatsResponse:
    user_total = _count(db, select(func.count(User.id)))
    active_total = _count(
        db,
        select(func.count(User.id)).where(
            User.status == AccountStatus.ACTIVE.value, User.is_active.is_(True)
        ),
    )
    suspended_total = _count(
        db, select(func.count(User.id)).where(User.status == AccountStatus.SUSPENDED.value)
    )
    inactive_total = _count(
        db,
        select(func.count(User.id)).where(
            (User.status == AccountStatus.INACTIVE.value)
            | ((User.status == AccountStatus.ACTIVE.value) & User.is_active.is_(False))
        ),
    )

    contests = db.scalars(select(Contest)).all()
    status_counts = {"draft": 0, "upcoming": 0, "ongoing": 0, "completed": 0, "cancelled": 0}
    for contest in contests:
        status_counts[contest.computed_status().value] += 1
    registrations = _count(db, select(func.count(ContestParticipant.id)))
    recent_rows = db.scalars(
        select(AuditLog).order_by(AuditLog.created_at.desc()).limit(recent_limit)
    ).all()

    return AdminDashboardStatsResponse(
        total_users=user_total,
        active_users=active_total,
        inactive_users=inactive_total,
        suspended_users=suspended_total,
        total_contests=len(contests),
        draft_contests=status_counts["draft"],
        upcoming_contests=status_counts["upcoming"],
        ongoing_contests=status_counts["ongoing"],
        completed_contests=status_counts["completed"],
        cancelled_contests=status_counts["cancelled"],
        total_registrations=registrations,
        recent_activity=[_audit_item(db, row) for row in recent_rows],
    )


def list_users(
    db: Session,
    page: int,
    page_size: int,
    search: str | None = None,
    role: str | None = None,
    account_status: str | None = None,
) -> AdminUserListResponse:
    filters = []
    term = (search or "").strip()
    if term:
        escaped_term = term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        pattern = f"%{escaped_term}%"
        filters.append(or_(User.full_name.ilike(pattern, escape="\\"), User.username.ilike(pattern, escape="\\"), User.email.ilike(pattern, escape="\\")))
    if role:
        filters.append(User.role == role)
    if account_status:
        filters.append(User.status == account_status)
    total = _count(db, select(func.count(User.id)).where(*filters))
    rows = db.execute(
        select(User, UserProfile)
        .outerjoin(UserProfile, UserProfile.user_id == User.id)
        .where(*filters)
        .order_by(User.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()
    items = []
    for user, profile in rows:
        registrations = _count(
            db, select(func.count(ContestParticipant.id)).where(ContestParticipant.user_id == user.id)
        )
        items.append(
            AdminUserSummary(
                id=user.id,
                full_name=user.full_name,
                username=user.username,
                email=user.email,
                role=user.role,
                status=user.status,
                is_active=user.is_active,
                last_login_at=user.last_login_at,
                created_at=user.created_at,
                rating=profile.rating if profile else 1200,
                problems_solved_count=profile.problems_solved_count if profile else 0,
                contests_participated=registrations,
            )
        )
    return AdminUserListResponse(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=ceil(total / page_size) if total else 0,
    )


def get_user_detail(db: Session, user_id: UUID) -> AdminUserDetail:
    user = db.scalar(select(User).options(joinedload(User.profile)).where(User.id == user_id))
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")
    profile = user.profile
    registrations = _count(
        db, select(func.count(ContestParticipant.id)).where(ContestParticipant.user_id == user.id)
    )
    return AdminUserDetail(
        id=user.id,
        full_name=user.full_name,
        username=user.username,
        email=user.email,
        role=user.role,
        status=user.status,
        is_active=user.is_active,
        last_login_at=user.last_login_at,
        created_at=user.created_at,
        rating=profile.rating if profile else 1200,
        problems_solved_count=profile.problems_solved_count if profile else 0,
        contests_participated=registrations,
        avatar_url=profile.avatar_url if profile else None,
        headline=profile.headline if profile else None,
        bio=profile.bio if profile else None,
        location=profile.location if profile else None,
        country_code=profile.country_code if profile else None,
        github_url=profile.github_url if profile else None,
        website_url=profile.website_url if profile else None,
        is_public=profile.is_public if profile else True,
        current_streak=profile.current_streak if profile else 0,
        longest_streak=profile.longest_streak if profile else 0,
        total_submissions_count=profile.total_submissions_count if profile else 0,
        accepted_submissions_count=profile.accepted_submissions_count if profile else 0,
        contest_wins_count=profile.contest_wins_count if profile else 0,
    )


def update_user_access(
    db: Session,
    actor: User,
    target_id: UUID,
    payload: AdminUserStatusUpdateRequest,
    ip_address: str | None,
) -> AdminUserDetail:
    target = db.get(User, target_id)
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    changes = {
        key: value
        for key, value in payload.model_dump(exclude_unset=True).items()
        if value is not None
    }
    if not changes or all(value is None for value in changes.values()):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Provide at least one account change.")

    next_role = changes.get("role", target.role)
    next_status = changes.get("status", target.status)
    next_is_active = changes.get("is_active")
    if next_is_active is None:
        next_is_active = next_status == AccountStatus.ACTIVE.value
    if next_status == AccountStatus.ACTIVE.value and "is_active" not in changes:
        next_is_active = True
    if next_status != AccountStatus.ACTIVE.value and "is_active" not in changes:
        next_is_active = False
    if not next_is_active and next_status == AccountStatus.ACTIVE.value:
        next_status = AccountStatus.INACTIVE.value
    if next_is_active and next_status != AccountStatus.ACTIVE.value:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="An account can be active only when its status is active.",
        )

    will_be_active_admin = next_role == UserRole.ADMIN.value and next_status == AccountStatus.ACTIVE.value and next_is_active
    if target.id == actor.id and not will_be_active_admin:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot deactivate, suspend, or remove your own administrator access.",
        )
    removing_active_admin = (
        target.role == UserRole.ADMIN.value
        and target.status == AccountStatus.ACTIVE.value
        and target.is_active
        and not will_be_active_admin
    )
    if removing_active_admin:
        other_admin_count = _count(
            db,
            select(func.count(User.id)).where(
                User.id != target.id,
                User.role == UserRole.ADMIN.value,
                User.status == AccountStatus.ACTIVE.value,
                User.is_active.is_(True),
            ),
        )
        if other_admin_count == 0:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="The last active administrator cannot be removed or deactivated.",
            )

    before = {"role": target.role, "status": target.status, "is_active": target.is_active}
    target.role = next_role
    target.status = next_status
    target.is_active = next_is_active
    db.add(
        AuditLog(
            actor_user_id=actor.id,
            action="user_access_updated",
            target_type="user",
            target_id=str(target.id),
            details={
                "before": before,
                "after": {"role": target.role, "status": target.status, "is_active": target.is_active},
                "reason": changes.get("reason"),
            },
            ip_address=ip_address,
        )
    )
    db.commit()
    return get_user_detail(db, target.id)


def list_audit_logs(db: Session, page: int, page_size: int) -> AuditLogListResponse:
    total = _count(db, select(func.count(AuditLog.id)))
    rows = db.scalars(
        select(AuditLog)
        .order_by(AuditLog.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()
    return AuditLogListResponse(
        items=[_audit_item(db, row) for row in rows],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=ceil(total / page_size) if total else 0,
    )

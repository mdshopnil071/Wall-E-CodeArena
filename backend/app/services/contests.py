import re
import uuid
from datetime import datetime, timezone
from math import ceil
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.audit_log import AuditLog
from app.models.contest import (
    Contest,
    ContestParticipant,
    ContestProblem,
    ContestStatus,
    ParticipantStatus,
)
from app.models.user import User, UserProfile
from app.schemas.contest import (
    ContestCancelRequest,
    ContestCreateRequest,
    ContestDetailResponse,
    ContestListResponse,
    ContestParticipantItem,
    ContestParticipantListResponse,
    ContestProblemResponse,
    ContestRegistrationResponse,
    ContestSummaryResponse,
    ContestUpdateRequest,
)


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def _slugify(value: str) -> str:
    return re.sub(r"-+", "-", re.sub(r"[^a-z0-9]+", "-", value.lower())).strip("-")


def _get_contest(db: Session, contest_id: UUID, *, lock: bool = False) -> Contest:
    stmt = select(Contest).where(Contest.id == contest_id)
    if lock:
        stmt = stmt.with_for_update()
    contest = db.scalar(stmt)
    if contest is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Contest not found.")
    return contest


def _log(db: Session, actor: User, action: str, contest: Contest, ip: str | None, details: dict) -> None:
    db.add(
        AuditLog(
            actor_user_id=actor.id,
            action=action,
            target_type="contest",
            target_id=str(contest.id),
            details=details,
            ip_address=ip,
        )
    )


def _participant_count(db: Session, contest_id: UUID) -> int:
    return int(
        db.scalar(
            select(func.count(ContestParticipant.id)).where(
                ContestParticipant.contest_id == contest_id,
                ContestParticipant.status == ParticipantStatus.REGISTERED.value,
            )
        )
        or 0
    )


def _registration_open(contest: Contest, now: datetime) -> bool:
    status_now = contest.computed_status(now)
    if status_now not in (ContestStatus.UPCOMING, ContestStatus.ONGOING):
        return False
    if status_now == ContestStatus.ONGOING and not contest.allow_late_registration:
        return False
    if contest.allow_late_registration:
        return _aware(now) < _aware(contest.end_time)
    return _aware(now) <= _aware(contest.registration_deadline)


def _summary(
    db: Session,
    contest: Contest,
    now: datetime,
    user_id: UUID | None = None,
) -> ContestSummaryResponse:
    count = _participant_count(db, contest.id)
    registration_status = None
    if user_id is not None:
        registration_status = db.scalar(
            select(ContestParticipant.status).where(
                ContestParticipant.contest_id == contest.id,
                ContestParticipant.user_id == user_id,
            )
        )
    has_capacity = contest.max_participants is None or count < contest.max_participants
    return ContestSummaryResponse(
        id=contest.id,
        slug=contest.slug,
        title=contest.title,
        short_description=contest.short_description,
        scoring_type=contest.scoring_type,
        start_time=contest.start_time,
        end_time=contest.end_time,
        registration_deadline=contest.registration_deadline,
        duration_minutes=max(0, int((_aware(contest.end_time) - _aware(contest.start_time)).total_seconds() // 60)),
        max_participants=contest.max_participants,
        participant_count=count,
        is_published=contest.is_published,
        is_cancelled=contest.is_cancelled,
        status=contest.computed_status(now).value,
        registration_status=registration_status,
        can_register=_registration_open(contest, now)
        and has_capacity
        and registration_status != ParticipantStatus.REGISTERED.value,
        allow_late_registration=contest.allow_late_registration,
        allow_registration_cancel=contest.allow_registration_cancel,
        created_at=contest.created_at,
    )


def _validate_schedule(
    *,
    start: datetime,
    end: datetime,
    deadline: datetime,
    late_registration: bool,
) -> None:
    if _aware(end) <= _aware(start):
        raise HTTPException(status_code=422, detail="Contest end time must be after its start time.")
    if _aware(deadline) > _aware(end):
        raise HTTPException(status_code=422, detail="Registration deadline cannot be after contest end.")
    if not late_registration and _aware(deadline) > _aware(start):
        raise HTTPException(
            status_code=422,
            detail="Registration deadline must be on or before contest start unless late registration is enabled.",
        )


def _validate_scoring(scoring_type: str, scoring_config: dict | None) -> None:
    if scoring_type != "time_bonus" or not scoring_config:
        return
    bonus = scoring_config.get("time_bonus_per_minute", 0)
    if isinstance(bonus, bool) or not isinstance(bonus, int) or bonus < 0:
        raise HTTPException(
            status_code=422,
            detail="time_bonus scoring_config.time_bonus_per_minute must be a non-negative integer.",
        )


def list_contests(
    db: Session,
    *,
    page: int,
    page_size: int,
    status_filter: str | None,
    search: str | None,
    sort_by: str,
    sort_order: str,
    include_drafts: bool,
    user_id: UUID | None,
) -> ContestListResponse:
    now = _utc_now()
    stmt = select(Contest)
    if not include_drafts:
        stmt = stmt.where(Contest.is_published.is_(True))
    if search:
        term = f"%{search.strip()}%"
        stmt = stmt.where(
            Contest.title.ilike(term)
            | Contest.slug.ilike(term)
            | Contest.short_description.ilike(term)
        )
    if status_filter == "draft":
        stmt = stmt.where(Contest.is_published.is_(False), Contest.is_cancelled.is_(False))
    elif status_filter == "cancelled":
        stmt = stmt.where(Contest.is_cancelled.is_(True))
    elif status_filter == "upcoming":
        stmt = stmt.where(
            Contest.is_published.is_(True), Contest.is_cancelled.is_(False), Contest.start_time > now
        )
    elif status_filter == "ongoing":
        stmt = stmt.where(
            Contest.is_published.is_(True),
            Contest.is_cancelled.is_(False),
            Contest.start_time <= now,
            Contest.end_time > now,
        )
    elif status_filter == "completed":
        stmt = stmt.where(
            Contest.is_published.is_(True), Contest.is_cancelled.is_(False), Contest.end_time <= now
        )

    total = int(db.scalar(select(func.count()).select_from(stmt.subquery())) or 0)
    sort_columns = {
        "title": Contest.title,
        "start_time": Contest.start_time,
        "end_time": Contest.end_time,
        "created_at": Contest.created_at,
    }
    sort_column = sort_columns[sort_by]
    stmt = stmt.order_by(sort_column.asc() if sort_order == "asc" else sort_column.desc(), Contest.id)
    contests = db.scalars(stmt.offset((page - 1) * page_size).limit(page_size)).all()
    return ContestListResponse(
        items=[_summary(db, contest, now, user_id) for contest in contests],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=ceil(total / page_size) if total else 0,
        server_time=now,
    )


def get_contest(
    db: Session, slug: str, user_id: UUID | None = None, *, allow_draft: bool = False
) -> ContestDetailResponse:
    contest = db.scalar(select(Contest).where(Contest.slug == slug.lower()))
    if contest is None or (not contest.is_published and not allow_draft):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Contest not found.")
    now = _utc_now()
    base = _summary(db, contest, now, user_id).model_dump()
    problem_ids = db.scalars(
        select(ContestProblem.problem_id)
        .where(ContestProblem.contest_id == contest.id)
        .order_by(ContestProblem.created_at, ContestProblem.problem_id)
    ).all()
    return ContestDetailResponse(
        **base,
        description=contest.description,
        rules=contest.rules,
        scoring_config=contest.scoring_config,
        cancelled_reason=contest.cancelled_reason,
        server_time=now,
        problem_ids=list(problem_ids),
    )


def create_contest(
    db: Session,
    actor: User,
    payload: ContestCreateRequest,
    ip: str | None,
) -> ContestDetailResponse:
    if payload.is_published:
        raise HTTPException(
            status_code=422,
            detail="Create contests as drafts, link their problems, then publish them.",
        )
    _validate_schedule(
        start=payload.start_time,
        end=payload.end_time,
        deadline=payload.registration_deadline,
        late_registration=payload.allow_late_registration,
    )
    _validate_scoring(payload.scoring_type, payload.scoring_config)
    slug = _slugify(payload.slug or payload.title)
    if not slug:
        raise HTTPException(status_code=422, detail="Contest slug must contain letters or numbers.")
    if payload.slug is None:
        slug = f"{slug}-{uuid.uuid4().hex[:8]}"
    if db.scalar(select(Contest.id).where(Contest.slug == slug)):
        raise HTTPException(status_code=409, detail="A contest with that slug already exists.")

    contest = Contest(
        slug=slug,
        title=payload.title.strip(),
        short_description=payload.short_description.strip(),
        description=payload.description,
        rules=payload.rules,
        scoring_type=payload.scoring_type,
        scoring_config=payload.scoring_config,
        start_time=payload.start_time,
        end_time=payload.end_time,
        registration_deadline=payload.registration_deadline,
        max_participants=payload.max_participants,
        allow_late_registration=payload.allow_late_registration,
        allow_registration_cancel=payload.allow_registration_cancel,
        is_published=payload.is_published,
        created_by=actor.id,
    )
    db.add(contest)
    try:
        db.flush()
        _log(db, actor, "contest_created", contest, ip, {"slug": contest.slug, "published": contest.is_published})
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail="Contest slug already exists.") from exc
    db.refresh(contest)
    return get_contest(db, contest.slug, actor.id, allow_draft=True)


def _validate_publication(start: datetime, deadline: datetime, late: bool, now: datetime) -> None:
    if _aware(start) <= _aware(now):
        raise HTTPException(status_code=422, detail="A contest must be published before its start time.")
    if not late and _aware(deadline) < _aware(now):
        raise HTTPException(status_code=422, detail="Registration deadline has already passed.")


def update_contest(
    db: Session,
    actor: User,
    contest_id: UUID,
    payload: ContestUpdateRequest,
    ip: str | None,
) -> ContestDetailResponse:
    contest = _get_contest(db, contest_id, lock=True)
    now = _utc_now()
    current_status = contest.computed_status(now)
    if current_status not in (ContestStatus.DRAFT, ContestStatus.UPCOMING):
        raise HTTPException(status_code=409, detail="Only draft or upcoming contests can be edited.")
    changes = {key: value for key, value in payload.model_dump(exclude_unset=True).items() if value is not None}
    if not changes:
        raise HTTPException(status_code=422, detail="Provide at least one contest change.")
    values = {
        "start_time": contest.start_time,
        "end_time": contest.end_time,
        "registration_deadline": contest.registration_deadline,
        "allow_late_registration": contest.allow_late_registration,
    }
    values.update({key: value for key, value in changes.items() if key in values})
    _validate_schedule(
        start=values["start_time"],
        end=values["end_time"],
        deadline=values["registration_deadline"],
        late_registration=values["allow_late_registration"],
    )
    _validate_scoring(
        changes.get("scoring_type", contest.scoring_type),
        changes.get("scoring_config", contest.scoring_config),
    )
    if current_status == ContestStatus.UPCOMING and _aware(values["start_time"]) <= now:
        raise HTTPException(status_code=422, detail="An upcoming contest cannot be moved into the past.")
    if "max_participants" in changes and changes["max_participants"] is not None:
        if _participant_count(db, contest.id) > changes["max_participants"]:
            raise HTTPException(status_code=409, detail="Capacity cannot be lower than current registrations.")
    before = {key: getattr(contest, key) for key in changes}
    for key, value in changes.items():
        setattr(contest, key, value)
    _log(db, actor, "contest_updated", contest, ip, {"before": before, "after": changes})
    db.commit()
    return get_contest(db, contest.slug, actor.id, allow_draft=True)


def set_contest_published(
    db: Session, actor: User, contest_id: UUID, published: bool, ip: str | None
) -> ContestDetailResponse:
    contest = _get_contest(db, contest_id, lock=True)
    now = _utc_now()
    state = contest.computed_status(now)
    if published:
        if contest.is_cancelled or state != ContestStatus.DRAFT:
            raise HTTPException(status_code=409, detail="Only a non-cancelled draft can be published.")
        problem_count = int(
            db.scalar(
                select(func.count(ContestProblem.id)).where(ContestProblem.contest_id == contest.id)
            )
            or 0
        )
        if problem_count == 0:
            raise HTTPException(status_code=409, detail="Link at least one problem before publishing.")
        _validate_publication(contest.start_time, contest.registration_deadline, contest.allow_late_registration, now)
    else:
        if state not in (ContestStatus.DRAFT, ContestStatus.UPCOMING):
            raise HTTPException(status_code=409, detail="Ongoing or completed contests cannot be unpublished.")
        if _participant_count(db, contest.id):
            raise HTTPException(status_code=409, detail="A contest with registrations cannot be unpublished.")
    contest.is_published = published
    _log(db, actor, "contest_published" if published else "contest_unpublished", contest, ip, {})
    db.commit()
    return get_contest(db, contest.slug, actor.id, allow_draft=True)


def cancel_contest(
    db: Session,
    actor: User,
    contest_id: UUID,
    payload: ContestCancelRequest,
    ip: str | None,
) -> ContestDetailResponse:
    contest = _get_contest(db, contest_id, lock=True)
    state = contest.computed_status(_utc_now())
    if state not in (ContestStatus.DRAFT, ContestStatus.UPCOMING):
        raise HTTPException(status_code=409, detail="Only draft or upcoming contests can be cancelled.")
    contest.is_cancelled = True
    contest.cancelled_reason = payload.reason.strip()
    _log(db, actor, "contest_cancelled", contest, ip, {"reason": contest.cancelled_reason})
    db.commit()
    return get_contest(db, contest.slug, actor.id, allow_draft=True)


def register_for_contest(db: Session, user: User, contest_id: UUID) -> ContestRegistrationResponse:
    now = _utc_now()
    contest = _get_contest(db, contest_id, lock=True)
    if not _registration_open(contest, now):
        raise HTTPException(status_code=409, detail="Registration is closed for this contest.")
    participant = db.scalar(
        select(ContestParticipant)
        .where(ContestParticipant.contest_id == contest.id, ContestParticipant.user_id == user.id)
        .with_for_update()
    )
    if participant and participant.status == ParticipantStatus.REGISTERED.value:
        raise HTTPException(status_code=409, detail="You are already registered for this contest.")
    if participant and participant.status == ParticipantStatus.DISQUALIFIED.value:
        raise HTTPException(status_code=403, detail="Disqualified users cannot register again.")
    if contest.max_participants is not None and _participant_count(db, contest.id) >= contest.max_participants:
        raise HTTPException(status_code=409, detail="This contest has reached its participant limit.")
    if participant is None:
        participant = ContestParticipant(contest_id=contest.id, user_id=user.id)
        db.add(participant)
    else:
        participant.status = ParticipantStatus.REGISTERED.value
        participant.registered_at = now
        participant.cancelled_at = None
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail="You are already registered for this contest.") from exc
    db.refresh(participant)
    return ContestRegistrationResponse(
        contest_id=contest.id,
        user_id=user.id,
        status=participant.status,
        registered_at=participant.registered_at,
        cancelled_at=participant.cancelled_at,
        message="Registration confirmed.",
    )


def cancel_registration(db: Session, user: User, contest_id: UUID) -> ContestRegistrationResponse:
    now = _utc_now()
    contest = _get_contest(db, contest_id, lock=True)
    if not contest.allow_registration_cancel or contest.computed_status(now) != ContestStatus.UPCOMING:
        raise HTTPException(status_code=409, detail="Registration can no longer be cancelled.")
    participant = db.scalar(
        select(ContestParticipant)
        .where(ContestParticipant.contest_id == contest.id, ContestParticipant.user_id == user.id)
        .with_for_update()
    )
    if participant is None or participant.status != ParticipantStatus.REGISTERED.value:
        raise HTTPException(status_code=404, detail="Active registration not found.")
    participant.status = ParticipantStatus.CANCELLED.value
    participant.cancelled_at = now
    db.commit()
    return ContestRegistrationResponse(
        contest_id=contest.id,
        user_id=user.id,
        status=participant.status,
        registered_at=participant.registered_at,
        cancelled_at=participant.cancelled_at,
        message="Registration cancelled.",
    )


def list_participants(db: Session, contest_id: UUID, page: int, page_size: int) -> ContestParticipantListResponse:
    contest = _get_contest(db, contest_id)
    base = (
        select(ContestParticipant, User, UserProfile)
        .join(User, User.id == ContestParticipant.user_id)
        .outerjoin(UserProfile, UserProfile.user_id == User.id)
        .where(
            ContestParticipant.contest_id == contest.id,
            ContestParticipant.status == ParticipantStatus.REGISTERED.value,
        )
    )
    total = int(db.scalar(select(func.count()).select_from(base.subquery())) or 0)
    rows = db.execute(
        base.order_by(ContestParticipant.registered_at, User.username)
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()
    return ContestParticipantListResponse(
        contest_id=contest.id,
        contest_title=contest.title,
        items=[
            ContestParticipantItem(
                id=participant.id,
                user_id=user.id,
                username=user.username,
                full_name=user.full_name,
                avatar_url=profile.avatar_url if profile else None,
                status=participant.status,
                score=participant.score,
                problems_solved=participant.problems_solved,
                total_penalty_seconds=participant.total_penalty_seconds,
                final_rank=participant.final_rank,
                registered_at=participant.registered_at,
            )
            for participant, user, profile in rows
        ],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=ceil(total / page_size) if total else 0,
    )


def active_contest_status(db: Session, user_id: UUID) -> tuple[list[UUID], datetime]:
    now = _utc_now()
    rows = db.execute(
        select(Contest, ContestParticipant)
        .join(ContestParticipant, ContestParticipant.contest_id == Contest.id)
        .where(
            ContestParticipant.user_id == user_id,
            ContestParticipant.status == ParticipantStatus.REGISTERED.value,
            Contest.is_published.is_(True),
            Contest.is_cancelled.is_(False),
            Contest.start_time <= now,
            Contest.end_time > now,
        )
    ).all()
    return [contest.id for contest, _ in rows], now


def add_contest_problem(
    db: Session, actor: User, contest_id: UUID, problem_id: UUID, ip: str | None
) -> ContestProblemResponse:
    contest = _get_contest(db, contest_id, lock=True)
    state = contest.computed_status(_utc_now())
    if state not in (ContestStatus.DRAFT, ContestStatus.UPCOMING):
        raise HTTPException(status_code=409, detail="Problems cannot be changed after a contest starts.")
    if state == ContestStatus.UPCOMING and _participant_count(db, contest.id):
        raise HTTPException(status_code=409, detail="The problem list is frozen after users register.")
    exists = db.scalar(
        select(ContestProblem.id).where(
            ContestProblem.contest_id == contest.id, ContestProblem.problem_id == problem_id
        )
    )
    if exists:
        raise HTTPException(status_code=409, detail="Problem is already linked to this contest.")
    db.add(ContestProblem(contest_id=contest.id, problem_id=problem_id))
    _log(db, actor, "contest_problem_linked", contest, ip, {"problem_id": str(problem_id)})
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail="Problem is already linked to this contest.") from exc
    return ContestProblemResponse(contest_id=contest.id, problem_id=problem_id, message="Problem linked.")


def remove_contest_problem(
    db: Session, actor: User, contest_id: UUID, problem_id: UUID, ip: str | None
) -> ContestProblemResponse:
    contest = _get_contest(db, contest_id, lock=True)
    state = contest.computed_status(_utc_now())
    if state not in (ContestStatus.DRAFT, ContestStatus.UPCOMING):
        raise HTTPException(status_code=409, detail="Problems cannot be changed after a contest starts.")
    if state == ContestStatus.UPCOMING and _participant_count(db, contest.id):
        raise HTTPException(status_code=409, detail="The problem list is frozen after users register.")
    link = db.scalar(
        select(ContestProblem).where(
            ContestProblem.contest_id == contest.id, ContestProblem.problem_id == problem_id
        )
    )
    if link is None:
        raise HTTPException(status_code=404, detail="Contest problem link not found.")
    db.delete(link)
    _log(db, actor, "contest_problem_unlinked", contest, ip, {"problem_id": str(problem_id)})
    db.commit()
    return ContestProblemResponse(contest_id=contest.id, problem_id=problem_id, message="Problem unlinked.")

from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user, get_current_user_optional, require_admin
from app.models.user import User, UserRole
from app.schemas.contest import (
    ContestCancelRequest,
    ContestCreateRequest,
    ContestDetailResponse,
    ContestListResponse,
    ContestParticipantListResponse,
    ContestProblemResponse,
    ContestRegistrationResponse,
    ContestUpdateRequest,
)
from app.services.contests import (
    add_contest_problem,
    cancel_contest,
    cancel_registration,
    create_contest,
    get_contest,
    list_contests,
    list_participants,
    register_for_contest,
    remove_contest_problem,
    set_contest_published,
    update_contest,
)

router = APIRouter(prefix="/contests", tags=["contests"])
admin_router = APIRouter(
    prefix="/admin/contests", tags=["admin contests"], dependencies=[Depends(require_admin)]
)


@router.get("", response_model=ContestListResponse)
def contests(
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_current_user_optional),
    status_filter: Literal["draft", "upcoming", "ongoing", "completed", "cancelled"] | None = Query(
        default=None, alias="status"
    ),
    search: str | None = Query(default=None, min_length=1, max_length=160),
    sort_by: Literal["title", "start_time", "end_time", "created_at"] = "start_time",
    sort_order: Literal["asc", "desc"] = "asc",
    include_drafts: bool = False,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
) -> ContestListResponse:
    if include_drafts and (current_user is None or current_user.role != UserRole.ADMIN.value):
        raise HTTPException(status_code=403, detail="Administrator privileges are required to view drafts.")
    return list_contests(
        db,
        page=page,
        page_size=page_size,
        status_filter=status_filter,
        search=search,
        sort_by=sort_by,
        sort_order=sort_order,
        include_drafts=include_drafts,
        user_id=current_user.id if current_user else None,
    )


@router.get("/{slug}", response_model=ContestDetailResponse)
def contest_detail(
    slug: str,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_current_user_optional),
) -> ContestDetailResponse:
    return get_contest(
        db,
        slug,
        current_user.id if current_user else None,
        allow_draft=bool(current_user and current_user.role == UserRole.ADMIN.value),
    )


@router.post("/{contest_id}/register", response_model=ContestRegistrationResponse, status_code=201)
def register(
    contest_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ContestRegistrationResponse:
    return register_for_contest(db, current_user, contest_id)


@router.delete("/{contest_id}/registration", response_model=ContestRegistrationResponse)
def unregister(
    contest_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ContestRegistrationResponse:
    return cancel_registration(db, current_user, contest_id)


@admin_router.post("", response_model=ContestDetailResponse, status_code=status.HTTP_201_CREATED)
def create(
    payload: ContestCreateRequest,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_admin),
) -> ContestDetailResponse:
    return create_contest(db, actor, payload, request.client.host if request.client else None)


@admin_router.patch("/{contest_id}", response_model=ContestDetailResponse)
def update(
    contest_id: UUID,
    payload: ContestUpdateRequest,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_admin),
) -> ContestDetailResponse:
    return update_contest(db, actor, contest_id, payload, request.client.host if request.client else None)


@admin_router.post("/{contest_id}/publish", response_model=ContestDetailResponse)
def publish(
    contest_id: UUID,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_admin),
) -> ContestDetailResponse:
    return set_contest_published(db, actor, contest_id, True, request.client.host if request.client else None)


@admin_router.post("/{contest_id}/unpublish", response_model=ContestDetailResponse)
def unpublish(
    contest_id: UUID,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_admin),
) -> ContestDetailResponse:
    return set_contest_published(db, actor, contest_id, False, request.client.host if request.client else None)


@admin_router.post("/{contest_id}/cancel", response_model=ContestDetailResponse)
def cancel(
    contest_id: UUID,
    payload: ContestCancelRequest,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_admin),
) -> ContestDetailResponse:
    return cancel_contest(db, actor, contest_id, payload, request.client.host if request.client else None)


@admin_router.get("/{contest_id}/participants", response_model=ContestParticipantListResponse)
def participants(
    contest_id: UUID,
    db: Session = Depends(get_db),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
) -> ContestParticipantListResponse:
    return list_participants(db, contest_id, page, page_size)


@admin_router.post("/{contest_id}/problems/{problem_id}", response_model=ContestProblemResponse)
def link_problem(
    contest_id: UUID,
    problem_id: UUID,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_admin),
) -> ContestProblemResponse:
    return add_contest_problem(db, actor, contest_id, problem_id, request.client.host if request.client else None)


@admin_router.delete("/{contest_id}/problems/{problem_id}", response_model=ContestProblemResponse)
def unlink_problem(
    contest_id: UUID,
    problem_id: UUID,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_admin),
) -> ContestProblemResponse:
    return remove_contest_problem(db, actor, contest_id, problem_id, request.client.host if request.client else None)

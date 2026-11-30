import json
import logging
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from math import ceil
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.contest import Contest, ContestParticipant, ParticipantStatus, TrustedSubmissionScore
from app.models.user import User, UserProfile
from app.schemas.leaderboard import LeaderboardEntry, LeaderboardResponse

logger = logging.getLogger(__name__)

try:
    from redis import Redis
except ImportError:  # Redis is an optional runtime service.
    Redis = None


@lru_cache(maxsize=1)
def _redis_client():
    if not settings.REDIS_URL or Redis is None:
        return None
    try:
        return Redis.from_url(
            settings.REDIS_URL,
            decode_responses=True,
            socket_connect_timeout=0.25,
            socket_timeout=0.25,
        )
    except Exception:
        logger.warning("Redis leaderboard caching is misconfigured; querying database.")
        return None


def invalidate_leaderboard_cache(contest_id: UUID | None = None) -> None:
    client = _redis_client()
    if client is None:
        return
    try:
        client.delete("walle:leaderboard:global")
        for pattern in ("walle:leaderboard:weekly:*", "walle:leaderboard:monthly:*"):
            keys = list(client.scan_iter(match=pattern, count=100))
            if keys:
                client.delete(*keys)
        if contest_id is not None:
            client.delete(f"walle:leaderboard:contest:{contest_id}")
    except Exception:
        logger.warning("Leaderboard cache invalidation failed; database remains authoritative.")


def _cache_read(key: str) -> list[LeaderboardEntry] | None:
    client = _redis_client()
    if client is None:
        return None
    try:
        data = client.get(key)
        if data:
            return [LeaderboardEntry.model_validate(item) for item in json.loads(data)]
    except Exception:
        logger.warning("Leaderboard cache read failed; querying database.")
    return None


def _cache_write(key: str, entries: list[LeaderboardEntry], ttl: int = 60) -> None:
    client = _redis_client()
    if client is None:
        return
    try:
        data = json.dumps([entry.model_dump(mode="json") for entry in entries])
        client.setex(key, ttl, data)
    except Exception:
        logger.warning("Leaderboard cache write failed; database remains authoritative.")


def _window(scope: str, now: datetime) -> tuple[datetime | None, str]:
    if scope == "global":
        return None, "walle:leaderboard:global"
    if scope == "weekly":
        start = datetime(now.year, now.month, now.day, tzinfo=timezone.utc) - timedelta(days=now.weekday())
        return start, f"walle:leaderboard:weekly:{start.date().isoformat()}"
    start = datetime(now.year, now.month, 1, tzinfo=timezone.utc)
    return start, f"walle:leaderboard:monthly:{start.date().isoformat()}"


def _activity_entries(db: Session, scope: str, now: datetime) -> list[LeaderboardEntry]:
    start, key = _window(scope, now)
    cached = _cache_read(key)
    if cached is not None:
        return cached

    filters = [
        TrustedSubmissionScore.verdict == "ACCEPTED",
        TrustedSubmissionScore.submitted_at <= now,
    ]
    if start is not None:
        filters.append(TrustedSubmissionScore.submitted_at >= start)
    per_problem = (
        select(
            TrustedSubmissionScore.user_id.label("user_id"),
            TrustedSubmissionScore.problem_id.label("problem_id"),
            func.max(TrustedSubmissionScore.score_awarded).label("best_score"),
            func.max(TrustedSubmissionScore.penalty_seconds).label("penalty"),
            func.max(TrustedSubmissionScore.submitted_at).label("last_accepted"),
        )
        .where(*filters)
        .group_by(TrustedSubmissionScore.user_id, TrustedSubmissionScore.problem_id)
        .subquery()
    )
    totals = (
        select(
            per_problem.c.user_id,
            func.sum(per_problem.c.best_score).label("total_score"),
            func.count(per_problem.c.problem_id).label("problems_solved"),
            func.sum(per_problem.c.penalty).label("total_penalty"),
            func.max(per_problem.c.last_accepted).label("last_accepted"),
        )
        .group_by(per_problem.c.user_id)
        .subquery()
    )
    accepted_counts = (
        select(
            TrustedSubmissionScore.user_id.label("user_id"),
            func.count(TrustedSubmissionScore.id).label("accepted_count"),
        )
        .where(*filters)
        .group_by(TrustedSubmissionScore.user_id)
        .subquery()
    )
    rows = db.execute(
        select(
            User,
            UserProfile,
            totals.c.total_score,
            totals.c.problems_solved,
            totals.c.total_penalty,
            totals.c.last_accepted,
            accepted_counts.c.accepted_count,
        )
        .join(totals, totals.c.user_id == User.id)
        .join(accepted_counts, accepted_counts.c.user_id == User.id)
        .outerjoin(UserProfile, UserProfile.user_id == User.id)
    ).all()
    # The SQL aggregates are the sole score source; users with no accepted record are omitted.
    entries = [
        LeaderboardEntry(
            rank=0,
            user_id=user.id,
            username=user.username,
            full_name=user.full_name,
            avatar_url=profile.avatar_url if profile else None,
            headline=profile.headline if profile else None,
            country_code=profile.country_code if profile else None,
            rating=profile.rating if profile else 0,
            total_score=int(total_score or 0),
            problems_solved=int(solved or 0),
            contest_wins=profile.contest_wins_count if profile else 0,
            current_streak=profile.current_streak if profile else 0,
            accepted_submissions=int(accepted_count or 0),
            total_penalty_seconds=int(penalty or 0),
            last_accepted_at=last_accepted,
        )
        for user, profile, total_score, solved, penalty, last_accepted, accepted_count in rows
    ]
    entries.sort(
        key=lambda entry: (
            -entry.total_score,
            -entry.problems_solved,
            -entry.contest_wins,
            -entry.rating,
            entry.username.lower(),
        )
    )
    entries = [entry.model_copy(update={"rank": index}) for index, entry in enumerate(entries, start=1)]
    _cache_write(key, entries)
    return entries


def contest_entries(db: Session, contest_id: UUID, now: datetime) -> tuple[Contest, list[LeaderboardEntry]]:
    contest = db.get(Contest, contest_id)
    if contest is None or not contest.is_published:
        from fastapi import HTTPException, status

        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Contest not found.")
    accepted_count = (
        select(func.count(TrustedSubmissionScore.id))
        .where(
            TrustedSubmissionScore.user_id == ContestParticipant.user_id,
            TrustedSubmissionScore.contest_id == ContestParticipant.contest_id,
            TrustedSubmissionScore.verdict == "ACCEPTED",
        )
        .correlate(ContestParticipant)
        .scalar_subquery()
    )
    participants = db.execute(
        select(ContestParticipant, User, UserProfile, accepted_count)
        .join(User, User.id == ContestParticipant.user_id)
        .outerjoin(UserProfile, UserProfile.user_id == User.id)
        .where(
            ContestParticipant.contest_id == contest.id,
            ContestParticipant.status == ParticipantStatus.REGISTERED.value,
        )
    ).all()
    items = [
        LeaderboardEntry(
            rank=0,
            user_id=user.id,
            username=user.username,
            full_name=user.full_name,
            avatar_url=profile.avatar_url if profile else None,
            headline=profile.headline if profile else None,
            country_code=profile.country_code if profile else None,
            rating=profile.rating if profile else 0,
            total_score=participant.score,
            problems_solved=participant.problems_solved,
            contest_wins=profile.contest_wins_count if profile else 0,
            current_streak=profile.current_streak if profile else 0,
            accepted_submissions=int(accepted_submissions or 0),
            total_penalty_seconds=participant.total_penalty_seconds,
            last_accepted_at=participant.last_accepted_at,
        )
        for participant, user, profile, accepted_submissions in participants
    ]
    items.sort(
        key=lambda entry: (
            -entry.total_score,
            -entry.problems_solved,
            entry.total_penalty_seconds,
            entry.last_accepted_at or datetime.max.replace(tzinfo=timezone.utc),
            entry.username.lower(),
        )
    )
    ranked = []
    prior_key = None
    prior_rank = 0
    for ordinal, entry in enumerate(items, start=1):
        tie_key = (
            entry.total_score,
            entry.problems_solved,
            entry.total_penalty_seconds,
            entry.last_accepted_at,
        )
        if tie_key != prior_key:
            prior_rank = ordinal
        ranked.append(entry.model_copy(update={"rank": prior_rank}))
        prior_key = tie_key
    return contest, ranked


def get_leaderboard(
    db: Session,
    *,
    scope: str,
    page: int,
    page_size: int,
    contest_id: UUID | None = None,
    current_user_id: UUID | None = None,
) -> LeaderboardResponse:
    now = datetime.now(timezone.utc)
    contest_title = None
    if scope == "contest":
        if contest_id is None:
            from fastapi import HTTPException

            raise HTTPException(status_code=422, detail="contest_id is required for contest scope.")
        contest, all_entries = contest_entries(db, contest_id, now)
        contest_title = contest.title
    else:
        all_entries = _activity_entries(db, scope, now)

    total = len(all_entries)
    current_entry = next((entry for entry in all_entries if entry.user_id == current_user_id), None)
    visible = [
        entry.model_copy(update={"is_current_user": entry.user_id == current_user_id})
        for entry in all_entries[(page - 1) * page_size : page * page_size]
    ]
    if current_entry is not None:
        current_entry = current_entry.model_copy(update={"is_current_user": True})
    return LeaderboardResponse(
        scope=scope,
        contest_id=contest_id,
        contest_title=contest_title,
        items=visible,
        current_user_entry=current_entry,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=ceil(total / page_size) if total else 0,
        generated_at=now,
    )

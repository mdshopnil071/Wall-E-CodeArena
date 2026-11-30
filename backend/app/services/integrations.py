from collections import defaultdict
from datetime import datetime, timezone
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.contest import (
    Contest,
    ContestParticipant,
    ContestProblem,
    ParticipantStatus,
    TrustedSubmissionScore,
)
from app.models.user import User, UserProfile
from app.schemas.integration import (
    ActiveContestStatusResponse,
    TrustedSubmissionScoreCreate,
    TrustedSubmissionScoreResponse,
)
from app.services.contests import active_contest_status


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def check_active_contests(db: Session, user_id: UUID) -> ActiveContestStatusResponse:
    if db.get(User, user_id) is None:
        raise HTTPException(status_code=404, detail="User not found.")
    contest_ids, checked_at = active_contest_status(db, user_id)
    return ActiveContestStatusResponse(
        user_id=user_id,
        in_active_contest=bool(contest_ids),
        active_contest_ids=contest_ids,
        ai_problem_assistance_allowed=not bool(contest_ids),
        checked_at=checked_at,
    )


def record_trusted_score(
    db: Session, payload: TrustedSubmissionScoreCreate
) -> TrustedSubmissionScoreResponse:
    now = datetime.now(timezone.utc)
    if _aware(payload.submitted_at) > now:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Submission timestamp cannot be in the future.",
        )
    existing = db.scalar(
        select(TrustedSubmissionScore).where(
            TrustedSubmissionScore.external_submission_id == payload.external_submission_id
        )
    )
    if existing:
        if not _matches(existing, payload):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Submission ID was already recorded with a different payload.",
            )
        return _response(existing, duplicate=True)

    if db.get(User, payload.user_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Submission user not found.")
    active_ids, _ = active_contest_status(db, payload.user_id)
    if active_ids and payload.contest_id is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A contest_id is required for submissions made while the user is in an active contest.",
        )
    contest: Contest | None = None
    participant: ContestParticipant | None = None
    if payload.contest_id is not None:
        contest = db.get(Contest, payload.contest_id)
        if contest is None:
            raise HTTPException(status_code=404, detail="Submission contest not found.")
        problem_is_linked = db.scalar(
            select(ContestProblem.id).where(
                ContestProblem.contest_id == contest.id,
                ContestProblem.problem_id == payload.problem_id,
            )
        )
        if not problem_is_linked:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="The problem is not associated with this contest.",
            )
        participant = db.scalar(
            select(ContestParticipant).where(
                ContestParticipant.contest_id == contest.id,
                ContestParticipant.user_id == payload.user_id,
            )
        )
        if participant is None or participant.status != ParticipantStatus.REGISTERED.value:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only registered contest participants can receive contest scores.",
            )
        submitted = _aware(payload.submitted_at)
        if not (_aware(contest.start_time) <= submitted < _aware(contest.end_time)):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Contest submission timestamp must be within the contest window.",
            )

    row = TrustedSubmissionScore(
        external_submission_id=payload.external_submission_id,
        user_id=payload.user_id,
        problem_id=payload.problem_id,
        problem_title=payload.problem_title,
        contest_id=payload.contest_id,
        verdict=payload.verdict,
        score_awarded=payload.score_awarded,
        penalty_seconds=payload.penalty_seconds,
        execution_time_ms=payload.execution_time_ms,
        memory_kb=payload.memory_kb,
        language=payload.language,
        difficulty=payload.difficulty,
        is_first_solve_for_problem=payload.is_first_solve_for_problem,
        submitted_at=payload.submitted_at,
    )
    db.add(row)
    try:
        db.flush()
        if contest is not None and participant is not None:
            _recompute_contest_standings(db, contest)
        _recompute_profile_counts(db, payload.user_id)
        if contest is not None:
            _recompute_contest_win_counts(db, contest.id)
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        existing = db.scalar(
            select(TrustedSubmissionScore).where(
                TrustedSubmissionScore.external_submission_id == payload.external_submission_id
            )
        )
        if existing and _matches(existing, payload):
            return _response(existing, duplicate=True)
        raise HTTPException(status_code=409, detail="Could not record this submission score.") from exc
    db.refresh(row)
    return _response(row, duplicate=False)


def _matches(row: TrustedSubmissionScore, payload: TrustedSubmissionScoreCreate) -> bool:
    fields = (
        "user_id",
        "problem_id",
        "problem_title",
        "contest_id",
        "verdict",
        "score_awarded",
        "penalty_seconds",
        "execution_time_ms",
        "memory_kb",
        "language",
        "difficulty",
        "is_first_solve_for_problem",
        "submitted_at",
    )
    for field in fields:
        left = getattr(row, field)
        right = getattr(payload, field)
        if field == "submitted_at":
            if _aware(left) != _aware(right):
                return False
        elif left != right:
            return False
    return True


def _response(row: TrustedSubmissionScore, *, duplicate: bool) -> TrustedSubmissionScoreResponse:
    return TrustedSubmissionScoreResponse(
        recorded=True,
        duplicate=duplicate,
        id=row.id,
        external_submission_id=row.external_submission_id,
        user_id=row.user_id,
        contest_id=row.contest_id,
        verdict=row.verdict,
        score_awarded=row.score_awarded,
    )


def _recompute_contest_standings(db: Session, contest: Contest) -> None:
    participants = db.scalars(
        select(ContestParticipant)
        .where(
            ContestParticipant.contest_id == contest.id,
            ContestParticipant.status == ParticipantStatus.REGISTERED.value,
        )
        .with_for_update()
    ).all()
    participant_by_user = {participant.user_id: participant for participant in participants}
    participant_ids = list(participant_by_user)
    submissions = db.scalars(
        select(TrustedSubmissionScore)
        .where(
            TrustedSubmissionScore.contest_id == contest.id,
            TrustedSubmissionScore.verdict == "ACCEPTED",
            TrustedSubmissionScore.user_id.in_(participant_ids) if participant_ids else False,
        )
        .order_by(TrustedSubmissionScore.submitted_at, TrustedSubmissionScore.id)
    ).all()
    by_user_problem: dict[tuple[UUID, UUID], list[TrustedSubmissionScore]] = defaultdict(list)
    for submission in submissions:
        by_user_problem[(submission.user_id, submission.problem_id)].append(submission)

    for participant in participants:
        solves = [
            rows
            for (user_id, _problem_id), rows in by_user_problem.items()
            if user_id == participant.user_id
        ]
        picked = []
        for rows in solves:
            earliest = rows[0]
            best = max(rows, key=lambda result: (result.score_awarded, -_aware(result.submitted_at).timestamp()))
            if contest.scoring_type == "standard_icpc":
                picked.append(earliest)
            else:
                picked.append(best)
        participant.problems_solved = len(picked)
        if contest.scoring_type == "standard_icpc":
            participant.score = len(picked)
        else:
            participant.score = sum(item.score_awarded for item in picked)
            if contest.scoring_type == "time_bonus" and contest.scoring_config:
                per_minute = max(0, int(contest.scoring_config.get("time_bonus_per_minute", 0)))
                duration = max(0, int((_aware(contest.end_time) - _aware(contest.start_time)).total_seconds() // 60))
                for item in picked:
                    elapsed = max(0, int((_aware(item.submitted_at) - _aware(contest.start_time)).total_seconds() // 60))
                    participant.score += max(0, duration - elapsed) * per_minute
        participant.total_penalty_seconds = sum(item.penalty_seconds for item in picked)
        participant.last_accepted_at = max((_aware(item.submitted_at) for item in picked), default=None)

    ordered = sorted(
        participants,
        key=lambda participant: (
            -participant.score,
            -participant.problems_solved,
            participant.total_penalty_seconds,
            _aware(participant.last_accepted_at).timestamp() if participant.last_accepted_at else float("inf"),
            str(participant.user_id),
        ),
    )
    prior_key = None
    prior_rank = 0
    for ordinal, participant in enumerate(ordered, start=1):
        tie_key = (
            participant.score,
            participant.problems_solved,
            participant.total_penalty_seconds,
            participant.last_accepted_at,
        )
        if tie_key != prior_key:
            prior_rank = ordinal
        participant.final_rank = prior_rank
        prior_key = tie_key


def _recompute_profile_counts(db: Session, user_id: UUID) -> None:
    profile = db.scalar(select(UserProfile).where(UserProfile.user_id == user_id))
    if profile is None:
        return
    total = int(
        db.scalar(
            select(func.count(TrustedSubmissionScore.id)).where(TrustedSubmissionScore.user_id == user_id)
        )
        or 0
    )
    accepted_rows = db.scalars(
        select(TrustedSubmissionScore).where(
            TrustedSubmissionScore.user_id == user_id,
            TrustedSubmissionScore.verdict == "ACCEPTED",
        )
    ).all()
    first_by_problem: dict[UUID, TrustedSubmissionScore] = {}
    for row in sorted(accepted_rows, key=lambda item: (_aware(item.submitted_at), str(item.id))):
        first_by_problem.setdefault(row.problem_id, row)
    profile.total_submissions_count = total
    profile.accepted_submissions_count = len(accepted_rows)
    profile.problems_solved_count = len(first_by_problem)
    profile.easy_solved_count = sum(row.difficulty == "easy" for row in first_by_problem.values())
    profile.medium_solved_count = sum(row.difficulty == "medium" for row in first_by_problem.values())
    profile.hard_solved_count = sum(row.difficulty == "hard" for row in first_by_problem.values())


def _recompute_contest_win_counts(db: Session, contest_id: UUID) -> None:
    user_ids = db.scalars(
        select(ContestParticipant.user_id).where(ContestParticipant.contest_id == contest_id)
    ).all()
    for user_id in set(user_ids):
        profile = db.scalar(select(UserProfile).where(UserProfile.user_id == user_id))
        if profile is not None:
            profile.contest_wins_count = int(
                db.scalar(
                    select(func.count(ContestParticipant.id)).where(
                        ContestParticipant.user_id == user_id,
                        ContestParticipant.final_rank == 1,
                        ContestParticipant.problems_solved > 0,
                        ContestParticipant.status == ParticipantStatus.REGISTERED.value,
                    )
                )
                or 0
            )

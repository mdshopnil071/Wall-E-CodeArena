from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.models.achievement import Achievement, UserAchievement
from app.models.contest import (
    Contest,
    ContestParticipant,
    ParticipantStatus,
    TrustedSubmissionScore,
)
from app.models.user import User, UserProfile
from app.schemas.user import (
    ActivityHistoryItem,
    AchievementItem,
    CodingStatsResponse,
    ContestHistoryItem,
    UserProfileResponse,
    UserProfileUpdateRequest,
)


def get_profile(
    db: Session, user_id: UUID, *, public_only: bool = False
) -> UserProfileResponse:
    user = db.scalar(
        select(User)
        .options(joinedload(User.profile))
        .where(User.id == user_id)
    )
    if user is None or user.profile is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Profile not found.")
    if public_only and not user.profile.is_public:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Profile not found.")

    profile = user.profile
    accepted = TrustedSubmissionScore.verdict == "ACCEPTED"
    all_submissions = db.scalar(
        select(func.count(TrustedSubmissionScore.id)).where(
            TrustedSubmissionScore.user_id == user.id
        )
    ) or 0
    accepted_submissions = db.scalar(
        select(func.count(TrustedSubmissionScore.id)).where(
            TrustedSubmissionScore.user_id == user.id, accepted
        )
    ) or 0
    solved_count = db.scalar(
        select(func.count(func.distinct(TrustedSubmissionScore.problem_id))).where(
            TrustedSubmissionScore.user_id == user.id, accepted
        )
    ) or 0
    difficulty_counts = {
        difficulty: db.scalar(
            select(func.count(func.distinct(TrustedSubmissionScore.problem_id))).where(
                TrustedSubmissionScore.user_id == user.id,
                accepted,
                func.lower(TrustedSubmissionScore.difficulty) == difficulty,
            )
        ) or 0
        for difficulty in ("easy", "medium", "hard")
    }
    contest_count = db.scalar(
        select(func.count(ContestParticipant.id)).where(
            ContestParticipant.user_id == user.id,
            ContestParticipant.status == ParticipantStatus.REGISTERED.value,
        )
    ) or 0
    wins = db.scalar(
        select(func.count(ContestParticipant.id)).where(
            ContestParticipant.user_id == user.id,
            ContestParticipant.status == ParticipantStatus.REGISTERED.value,
            ContestParticipant.final_rank == 1,
        )
    ) or 0

    stats = CodingStatsResponse(
        total_problems_solved=solved_count,
        easy_solved=difficulty_counts["easy"],
        medium_solved=difficulty_counts["medium"],
        hard_solved=difficulty_counts["hard"],
        total_submissions=all_submissions,
        accepted_submissions=accepted_submissions,
        acceptance_rate=(accepted_submissions / all_submissions * 100)
        if all_submissions
        else 0.0,
        rating=profile.rating,
        peak_rating=profile.peak_rating,
        current_streak=profile.current_streak,
        longest_streak=profile.longest_streak,
        contests_participated=contest_count,
        contest_wins=wins,
        global_rank=None,
    )

    achievement_rows = db.execute(
        select(Achievement, UserAchievement.unlocked_at)
        .join(UserAchievement, UserAchievement.achievement_id == Achievement.id)
        .where(UserAchievement.user_id == user.id)
        .order_by(UserAchievement.unlocked_at.desc())
    ).all()
    achievements = [
        AchievementItem(
            id=achievement.id,
            code=achievement.code,
            title=achievement.title,
            description=achievement.description,
            category=achievement.category,
            icon=achievement.icon,
            points=achievement.points,
            unlocked=True,
            unlocked_at=unlocked_at,
        )
        for achievement, unlocked_at in achievement_rows
    ]

    participation_rows = db.execute(
        select(ContestParticipant, Contest)
        .join(Contest, Contest.id == ContestParticipant.contest_id)
        .where(
            ContestParticipant.user_id == user.id,
            ContestParticipant.status == ParticipantStatus.REGISTERED.value,
        )
        .order_by(Contest.start_time.desc())
    ).all()
    contest_history = [
        ContestHistoryItem(
            contest_id=contest.id,
            slug=contest.slug,
            title=contest.title,
            status=contest.computed_status().value,
            registration_status=participant.status,
            start_time=contest.start_time,
            end_time=contest.end_time,
            score=participant.score,
            problems_solved=participant.problems_solved,
            final_rank=participant.final_rank,
            registered_at=participant.registered_at,
        )
        for participant, contest in participation_rows
    ]

    activity_rows = db.scalars(
        select(TrustedSubmissionScore)
        .where(TrustedSubmissionScore.user_id == user.id)
        .order_by(TrustedSubmissionScore.submitted_at.desc())
        .limit(20)
    ).all()
    recent_activity = [
        ActivityHistoryItem(
            id=entry.external_submission_id,
            problem_id=entry.problem_id,
            problem_title=entry.problem_title,
            verdict=entry.verdict,
            language=entry.language,
            execution_time_ms=entry.execution_time_ms,
            memory_kb=entry.memory_kb,
            score_awarded=entry.score_awarded,
            submitted_at=entry.submitted_at,
        )
        for entry in activity_rows
    ]

    return UserProfileResponse(
        user_id=user.id,
        full_name=user.full_name,
        username=user.username,
        email=None if public_only else user.email,
        role=user.role,
        status=user.status,
        avatar_url=profile.avatar_url,
        headline=profile.headline,
        bio=profile.bio,
        location=profile.location,
        country_code=profile.country_code,
        github_url=profile.github_url,
        website_url=profile.website_url,
        is_public=profile.is_public,
        member_since=user.created_at,
        stats=stats,
        achievements=achievements,
        contest_history=contest_history,
        recent_activity=recent_activity,
    )


def update_profile(
    db: Session, user: User, payload: UserProfileUpdateRequest
) -> UserProfileResponse:
    if user.profile is None:
        user.profile = UserProfile()
        db.flush()
    changes = payload.model_dump(exclude_unset=True)
    if "full_name" in changes:
        new_name = changes.pop("full_name")
        if new_name is not None:
            user.full_name = new_name
    for field, value in changes.items():
        setattr(user.profile, field, value)
    db.commit()
    db.refresh(user)
    return get_profile(db, user.id)

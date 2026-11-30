import enum
import uuid
from datetime import datetime, timezone

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    Uuid,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class ContestStatus(str, enum.Enum):
    DRAFT = "draft"
    UPCOMING = "upcoming"
    ONGOING = "ongoing"
    COMPLETED = "completed"
    CANCELLED = "cancelled"


class ParticipantStatus(str, enum.Enum):
    REGISTERED = "registered"
    CANCELLED = "cancelled"
    DISQUALIFIED = "disqualified"


class Contest(Base):
    """Timed coding contest entity designed for reuse by Person A's contest-problem association."""

    __tablename__ = "contests"
    __table_args__ = (
        CheckConstraint("end_time > start_time", name="end_after_start"),
        CheckConstraint("registration_deadline <= end_time", name="deadline_before_end"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    slug: Mapped[str] = mapped_column(String(160), unique=True, index=True, nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    short_description: Mapped[str] = mapped_column(String(500), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    rules: Mapped[str] = mapped_column(Text, nullable=False)

    scoring_type: Mapped[str] = mapped_column(
        String(40), default="standard_icpc", server_default="standard_icpc", nullable=False
    )
    scoring_config: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    start_time: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True, nullable=False)
    end_time: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True, nullable=False)
    registration_deadline: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )

    max_participants: Mapped[int | None] = mapped_column(Integer, nullable=True)
    allow_late_registration: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="false", nullable=False
    )
    allow_registration_cancel: Mapped[bool] = mapped_column(
        Boolean, default=True, server_default="true", nullable=False
    )
    is_published: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="false", index=True, nullable=False
    )
    is_cancelled: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="false", index=True, nullable=False
    )
    cancelled_reason: Mapped[str | None] = mapped_column(String(500), nullable=True)

    created_by: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    participants: Mapped[list["ContestParticipant"]] = relationship(
        "ContestParticipant",
        back_populates="contest",
        cascade="all, delete-orphan",
    )

    def computed_status(self, now: datetime | None = None) -> ContestStatus:
        """Determine authoritative server-side contest status using UTC time."""
        if self.is_cancelled:
            return ContestStatus.CANCELLED
        if not self.is_published:
            return ContestStatus.DRAFT
        current = now or datetime.now(timezone.utc)
        start = self.start_time if self.start_time.tzinfo else self.start_time.replace(tzinfo=timezone.utc)
        end = self.end_time if self.end_time.tzinfo else self.end_time.replace(tzinfo=timezone.utc)
        if current < start:
            return ContestStatus.UPCOMING
        if start <= current < end:
            return ContestStatus.ONGOING
        return ContestStatus.COMPLETED


class ContestParticipant(Base):
    """Tracks user registration and authoritative contest scores."""

    __tablename__ = "contest_participants"
    __table_args__ = (UniqueConstraint("contest_id", "user_id", name="uq_contest_user"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    contest_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("contests.id", ondelete="CASCADE"), index=True, nullable=False
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    status: Mapped[str] = mapped_column(
        String(20),
        default=ParticipantStatus.REGISTERED.value,
        server_default=ParticipantStatus.REGISTERED.value,
        index=True,
        nullable=False,
    )
    registered_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    # Server-managed authoritative contest scoring fields
    score: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    problems_solved: Mapped[int] = mapped_column(
        Integer, default=0, server_default="0", nullable=False
    )
    total_penalty_seconds: Mapped[int] = mapped_column(
        Integer, default=0, server_default="0", nullable=False
    )
    last_accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    final_rank: Mapped[int | None] = mapped_column(Integer, nullable=True)

    contest: Mapped["Contest"] = relationship("Contest", back_populates="participants")
    user = relationship("User", back_populates="contest_participations")


class ContestProblem(Base):
    """Contest-to-problem link; problem ownership and validation remain with Person A."""

    __tablename__ = "contest_problems"
    __table_args__ = (UniqueConstraint("contest_id", "problem_id", name="uq_contest_problem"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    contest_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("contests.id", ondelete="CASCADE"), index=True, nullable=False
    )
    # Deliberately no FK: the problems table belongs to Person A and may be migrated separately.
    problem_id: Mapped[uuid.UUID] = mapped_column(Uuid, index=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class TrustedSubmissionScore(Base):
    """
    Authoritative submission/score ledger populated ONLY by Person A's judging/evaluation
    integration or backend-verified admin/dev seed tools. Drives leaderboards and profile stats.
    """

    __tablename__ = "trusted_submission_scores"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    external_submission_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, unique=True, index=True, nullable=False
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    # Cross-module UUID reference to Person A's problems table (no hard FK so migrations stay decoupled)
    problem_id: Mapped[uuid.UUID] = mapped_column(Uuid, index=True, nullable=False)
    problem_title: Mapped[str | None] = mapped_column(String(200), nullable=True)
    contest_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("contests.id", ondelete="SET NULL"), index=True, nullable=True
    )
    verdict: Mapped[str] = mapped_column(String(40), index=True, nullable=False)
    score_awarded: Mapped[int] = mapped_column(
        Integer, default=0, server_default="0", nullable=False
    )
    penalty_seconds: Mapped[int] = mapped_column(
        Integer, default=0, server_default="0", nullable=False
    )
    execution_time_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    memory_kb: Mapped[int | None] = mapped_column(Integer, nullable=True)
    language: Mapped[str | None] = mapped_column(String(40), nullable=True)
    difficulty: Mapped[str | None] = mapped_column(String(20), nullable=True)
    is_first_solve_for_problem: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="false", nullable=False
    )
    submitted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), index=True, nullable=False
    )
    recorded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

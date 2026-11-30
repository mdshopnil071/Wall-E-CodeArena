"""Add cross-module contest-to-problem associations.

Revision ID: c91d2e7a4b61
Revises: 8a9482da5c47
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "c91d2e7a4b61"
down_revision: Union[str, Sequence[str], None] = "8a9482da5c47"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "contest_problems",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("contest_id", sa.Uuid(), nullable=False),
        sa.Column("problem_id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["contest_id"], ["contests.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("contest_id", "problem_id", name="uq_contest_problem"),
    )
    op.create_index("ix_contest_problems_contest_id", "contest_problems", ["contest_id"])
    op.create_index("ix_contest_problems_problem_id", "contest_problems", ["problem_id"])


def downgrade() -> None:
    op.drop_index("ix_contest_problems_problem_id", table_name="contest_problems")
    op.drop_index("ix_contest_problems_contest_id", table_name="contest_problems")
    op.drop_table("contest_problems")

"""Add one-time schedule dates and persistent project instructions."""

import sqlalchemy as sa
from alembic import op

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("schedules", sa.Column("run_at", sa.DateTime(), nullable=True))
    op.add_column(
        "projects",
        sa.Column("persistent_instructions", sa.Text(), nullable=False, server_default=""),
    )


def downgrade() -> None:
    op.execute("UPDATE schedules SET cron = '0 0 * * *', enabled = 0 WHERE run_at IS NOT NULL")
    op.drop_column("schedules", "run_at")
    op.drop_column("projects", "persistent_instructions")

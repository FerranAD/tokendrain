"""Add per-project GitHub repository administration access."""

import sqlalchemy as sa
from alembic import op

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "project_github_integrations",
        sa.Column(
            "allow_repository_admin", sa.Boolean(), nullable=False, server_default=sa.false()
        ),
    )


def downgrade() -> None:
    op.drop_column("project_github_integrations", "allow_repository_admin")

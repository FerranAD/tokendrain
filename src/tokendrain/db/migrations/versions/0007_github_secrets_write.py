"""Add per-project GitHub Actions repository secrets write access."""

import sqlalchemy as sa
from alembic import op

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "project_github_integrations",
        sa.Column("allow_secrets_write", sa.Boolean(), nullable=False, server_default=sa.false()),
    )


def downgrade() -> None:
    op.drop_column("project_github_integrations", "allow_secrets_write")

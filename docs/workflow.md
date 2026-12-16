# Projects, tasks & Runs

A project is the durable unit of work: its goal, Kanban board, workspace, development environment, and feedback stay available between executions. A Run selects one or more projects and sets their models, reasoning effort, and stopping conditions.

## Approve the work

![Kanban with approved tasks and agent discoveries](assets/kanban.png)

| Column | Meaning |
| --- | --- |
| Backlog | Ideas and agent discoveries waiting for your review. Only you can approve them. |
| Todo | Work you have approved for the agent to do. |
| In progress | Approved work to resume before starting Todo tasks. |
| Done | Completed tasks. Review the report and any repository contributions. |

The host rejects attempts by agents to move Backlog into approved work. If there are no In progress or Todo tasks left, the agent finishes. Add clear task descriptions and give repository and secret permissions only as needed for the work.

## Prepare a Run

1. Create a project with a description and Todo tasks.
2. Optionally connect a [GitHub repository](github-app.md) and add described secrets.
3. Select **Prepare Run**, choose projects, and set models and reasoning effort.
4. Choose [usage or runtime stopping conditions](usage-limits.md) and Graceful or Hard behavior.
5. Choose **Start now**, **Run later** with a delay such as `3h`, or **Repeat** for daily, weekday, or weekly runs in your chosen timezone. Custom cron is available in **Repeat**.

The dashboard shows observed account usage, active Runs, projects, and schedules. During a Run, follow activity and checkpoints. In **Run instructions**, add one-time instructions for the next run and persistent instructions for every run. One-time instructions clear after a work checkpoint is saved. Persistent instructions stay until you edit or clear them.

On the Run page, **Stop gracefully** skips queued executions and gives active agents up to 90 seconds to settle work and save a final checkpoint. **Cancel run** can still interrupt the wrap-up.

## Inspect and continue

When a project is idle, **Workspace** lets you browse files, preview source, sanitized Markdown and images, and download files or ZIP archives. **VM storage** shows total capacity and supports storage growth while the project is idle.

The project VM is persistent. Workspace files, installed tools, OS configuration, homes, and caches survive between Runs. Tokendrain attaches its current control software each time. Cancelling or reaching a budget stops execution; it does not turn an incomplete project into a completed one. Execution outcomes and the last valid checkpoint are recorded separately.

Use feedback to change direction before the next Run. For host resource limits and recovery procedures, see [MicroVM operations](microvms.md).

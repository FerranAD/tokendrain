import { NumberInput } from './number-input';
import type { AgentStatus } from './types';
import { Icon } from './icons';
import { ModelSelector } from './model-selector';
import { confirmDiscardChanges, UnsavedNotice, useUnsavedChanges } from './drafts';
import { ActivityTimeline } from './activity';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Dispatch, ReactNode, SetStateAction } from 'react';
import { mutate, useAction, useEvents, useResource } from './api';
import type {
  ProjectGitHub,
  LiveEvent,
  Project,
  ProjectConfig,
  Run,
  RunTemplate,
  Schedule,
  StopCondition,
  UsageWindow,
} from './types';
import {
  ActionNotice,
  Badge,
  conditionLabel,
  date,
  duration,
  Empty,
  ErrorNotice,
  Link,
  Loading,
  PageTitle,
  ReportView,
  ExecutionOutcome,
  shortId,
  UsageCards,
  useNavigation,
} from './ui';

const terminal = new Set(['completed', 'cancelled', 'failed', 'blocked', 'stopped']);

export function RunTable({ runs }: { runs: Run[] }) {
  if (!runs.length)
    return (
      <Empty
        title="No runs yet"
        action={
          <Link className="button primary" href="/prepare">
            Prepare your first run
          </Link>
        }
      >
        Give one or more projects some time with an agent.
      </Empty>
    );
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>Run</th>
            <th>Status</th>
            <th>Projects</th>
            <th>Created</th>
            <th>Execution</th>
          </tr>
        </thead>
        <tbody>
          {runs.map((run) => (
            <tr key={run.id}>
              <td>
                <Link href={`/runs/${run.id}`} className="mono">
                  {shortId(run.id)}
                </Link>
              </td>
              <td>
                <Badge status={run.status} />
                {run.executions?.find((execution) => execution.termination_reason)
                  ?.termination_reason && (
                  <span className="table-subtext">
                    {run.executions
                      .find((execution) => execution.termination_reason)
                      ?.termination_reason?.replaceAll('_', ' ')}
                  </span>
                )}
              </td>
              <td>
                {run.executions
                  ?.map((execution) => execution.project_name || shortId(execution.project_id))
                  .join(', ') || 'Preparing'}
              </td>
              <td>{date(run.created_at)}</td>
              <td>
                <span className="run-policy">
                  {run.threshold_mode === 'hard' ? 'Hard limit' : 'Graceful stop'}
                </span>
                <span className="table-subtext">{run.parallel ? 'Parallel' : 'Sequential'}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function RunsPage() {
  const runs = useResource<Run[]>('/runs');
  return (
    <>
      <PageTitle
        title="Runs"
        actions={
          <Link className="button primary" href="/prepare">
            <Icon name="play" /> Prepare run
          </Link>
        }
      />
      <section className="panel">
        <ErrorNotice error={runs.error} />
        {runs.data ? <RunTable runs={runs.data} /> : <Loading />}
      </section>
    </>
  );
}

export function PrepareRunPage({
  selectedProject,
  scheduled = false,
}: {
  selectedProject?: string;
  scheduled?: boolean;
}) {
  const { go } = useNavigation();
  const [mode, setMode] = useState<'run' | 'later' | 'schedule'>(scheduled ? 'later' : 'run');
  const [name, setName] = useState('');
  const [delay, setDelay] = useState('3h');
  const [cron, setCron] = useState('0 9 * * *');
  const [timezone, setTimezone] = useState(
    Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
  );
  return (
    <>
      <PageTitle title="Prepare a run" />
      <RunBuilder
        selectedProject={selectedProject}
        draftContext={{ mode, name, delay, cron, timezone }}
        submitLabel={
          mode === 'run' ? 'Start run' : mode === 'later' ? 'Schedule run' : 'Create schedule'
        }
        onSubmit={async (template, saved) => {
          if (mode === 'run') {
            const result = await mutate<Run>('/runs', 'POST', template);
            saved();
            go(`/runs/${result.id}`);
          } else {
            const timing =
              mode === 'later'
                ? { run_at: new Date(Date.now() + delayMilliseconds(delay)).toISOString() }
                : { cron };
            await mutate('/schedules', 'POST', {
              name: name.trim() || (mode === 'later' ? 'One-time run' : 'Recurring run'),
              ...timing,
              timezone,
              enabled: true,
              run_template: template,
            });
            saved();
            go('/schedules');
          }
        }}
      >
        <section className="panel">
          <h2>When to run</h2>
          <div className="segmented">
            <button
              type="button"
              className={mode === 'run' ? 'selected' : ''}
              aria-pressed={mode === 'run'}
              onClick={() => setMode('run')}
            >
              Start now
            </button>
            <button
              type="button"
              className={mode === 'later' ? 'selected' : ''}
              aria-pressed={mode === 'later'}
              onClick={() => setMode('later')}
            >
              Run later
            </button>
            <button
              type="button"
              className={mode === 'schedule' ? 'selected' : ''}
              aria-pressed={mode === 'schedule'}
              onClick={() => setMode('schedule')}
            >
              Repeat
            </button>
          </div>
          {mode === 'later' && (
            <div className="form-grid top-space">
              <label>
                Start in
                <input value={delay} onChange={(e) => setDelay(e.target.value)} required />
                <span className="hint">Enter a delay such as 30m, 3h, or 2 days.</span>
              </label>
              <label>
                Schedule name (optional)
                <input value={name} onChange={(e) => setName(e.target.value)} maxLength={200} />
              </label>
            </div>
          )}
          {mode === 'schedule' && (
            <ScheduleFields {...{ name, setName, cron, setCron, timezone, setTimezone }} />
          )}
        </section>
      </RunBuilder>
    </>
  );
}

function sameWindow(condition: StopCondition, window: UsageWindow) {
  return (
    condition.kind === 'usage' &&
    condition.window_minutes === window.window_minutes &&
    (!condition.limit_id || condition.limit_id === window.limit_id)
  );
}

function GitHubRunWarning({ id }: { id: string }) {
  const integration = useResource<ProjectGitHub | null>(`/projects/${id}/github`);
  return integration.data?.policy_error ? (
    <div className="notice warning">{integration.data.policy_error}</div>
  ) : null;
}

function StopConditionsEditor({
  conditions,
  setConditions,
  numbered = false,
}: {
  conditions: StopCondition[];
  setConditions: Dispatch<SetStateAction<StopCondition[]>>;
  numbered?: boolean;
}) {
  const usage = useResource<UsageWindow[]>('/usage');
  const toggleCondition = (kind: 'provider_limit' | 'project_completed', checked: boolean) =>
    setConditions((old) =>
      checked
        ? [...old.filter((item) => item.kind !== kind), { kind }]
        : old.filter((item) => item.kind !== kind),
    );
  const elapsed = conditions.find((condition) => condition.kind === 'elapsed');
  const observed =
    usage.data?.filter((window) => window.window_minutes != null && window.window_minutes > 0) ??
    [];
  const unavailable = conditions.filter(
    (condition) =>
      condition.kind === 'usage' && !observed.some((window) => sameWindow(condition, window)),
  );
  return (
    <section className="panel builder-limits">
      <h2>{numbered && <span className="step-number">2</span>} When to stop</h2>
      <p className="muted">The first condition reached stops the run.</p>
      <ErrorNotice error={usage.error} />
      <div className="conditions">
        {observed.map((window, index) => {
          const condition = conditions.find((item) => sameWindow(item, window));
          return (
            <div className="condition-row" key={`${window.limit_id}-${index}`}>
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={!!condition}
                  onChange={(e) =>
                    setConditions((old) =>
                      e.target.checked
                        ? [
                            ...old,
                            {
                              kind: 'usage',
                              limit_id: window.limit_id,
                              window_minutes: window.window_minutes!,
                              used_percent: 95,
                            },
                          ]
                        : old.filter((item) => !sameWindow(item, window)),
                    )
                  }
                />
                <span>
                  {window.name || window.limit_id} · {duration(window.window_minutes)} window
                  reaches
                  <small className="condition-observation">
                    {window.used_percent.toFixed(1)}% used now
                    {window.resets_at && ` · Resets ${date(window.resets_at)}`}
                  </small>
                </span>
              </label>
              <label className="number-inline">
                <span className="sr-only">Usage threshold percent</span>
                <NumberInput
                  min={1}
                  max={100}
                  step={0.1}
                  required={!!condition}
                  disabled={!condition}
                  value={condition?.kind === 'usage' ? condition.used_percent : 95}
                  onValueChange={(value) =>
                    setConditions((old) =>
                      old.map((item) =>
                        sameWindow(item, window) ? { ...item, used_percent: value } : item,
                      ),
                    )
                  }
                />
                <span>% used</span>
              </label>
            </div>
          );
        })}
        {!observed.length && (
          <p className="small muted">
            Usage rules become available after your agent reports the account’s usage windows. You
            can use a runtime limit in the meantime.
          </p>
        )}
        {unavailable.map((condition, index) => (
          <div className="condition-row" key={index}>
            <span>
              {conditionLabel(condition)}{' '}
              <span className="muted small">(not currently observed)</span>
            </span>
            {condition.kind === 'usage' && (
              <label className="number-inline">
                <span className="sr-only">Usage threshold percent</span>
                <NumberInput
                  min={1}
                  max={100}
                  step={0.1}
                  required
                  value={condition.used_percent}
                  onValueChange={(value) =>
                    setConditions((old) =>
                      old.map((item) =>
                        item === condition ? { ...condition, used_percent: value } : item,
                      ),
                    )
                  }
                />
                <span>% used</span>
              </label>
            )}
            <button
              type="button"
              className="quiet"
              onClick={() => setConditions((old) => old.filter((item) => item !== condition))}
            >
              Remove
            </button>
          </div>
        ))}
        <div className="condition-row">
          <label className="checkbox">
            <input
              type="checkbox"
              checked={!!elapsed}
              onChange={(e) =>
                setConditions((old) =>
                  e.target.checked
                    ? [
                        ...old.filter((item) => item.kind !== 'elapsed'),
                        { kind: 'elapsed', seconds: 14400 },
                      ]
                    : old.filter((item) => item.kind !== 'elapsed'),
                )
              }
            />
            <span>Elapsed runtime reaches</span>
          </label>
          <label className="number-inline">
            <span className="sr-only">Runtime limit in hours</span>
            <NumberInput
              min={0.0167}
              max={168}
              step="any"
              disabled={!elapsed}
              required={!!elapsed}
              value={elapsed?.kind === 'elapsed' ? elapsed.seconds / 3600 : 4}
              onValueChange={(value) =>
                setConditions((old) =>
                  old.map((item) =>
                    item.kind === 'elapsed'
                      ? {
                          kind: 'elapsed',
                          seconds: Math.round(value * 3600),
                        }
                      : item,
                  ),
                )
              }
            />
            <span>hours</span>
          </label>
        </div>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={conditions.some((item) => item.kind === 'provider_limit')}
            onChange={(e) => toggleCondition('provider_limit', e.target.checked)}
          />
          <span>Provider usage limit prevents further work</span>
        </label>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={conditions.some((item) => item.kind === 'project_completed')}
            onChange={(e) => toggleCondition('project_completed', e.target.checked)}
          />
          <span>Project is complete</span>
        </label>
      </div>
    </section>
  );
}

function EditRunStopConditions({ run, close }: { run: Run; close: () => void }) {
  const [conditions, setConditions] = useState<StopCondition[]>(
    run.stop_conditions.filter((condition) => condition.kind !== 'deadline'),
  );
  const action = useAction();
  return (
    <form
      className="run-builder"
      onSubmit={(event) => {
        event.preventDefault();
        if (conditions.length)
          void action.run(async () => {
            await mutate(`/runs/${run.id}/stop-conditions`, 'PATCH', {
              stop_conditions: conditions,
            });
            close();
          });
      }}
    >
      <StopConditionsEditor conditions={conditions} setConditions={setConditions} />
      <ActionNotice {...action} />
      <div className="run-submit">
        <button type="button" className="quiet" disabled={action.busy} onClick={close}>
          Cancel
        </button>
        <button className="primary" disabled={action.busy || !conditions.length}>
          {action.busy ? 'Saving…' : 'Save stop conditions'}
        </button>
      </div>
    </form>
  );
}

export function RunBuilder({
  initial,
  selectedProject,
  children,
  onSubmit,
  submitLabel = 'Save',
  draftContext,
  usageTarget,
}: {
  initial?: RunTemplate;
  selectedProject?: string;
  children?: ReactNode;
  onSubmit: (template: RunTemplate, saved: () => void) => Promise<void>;
  submitLabel?: string;
  draftContext?: unknown;
  usageTarget?: { window_minutes: number; limit_id: string | null };
}) {
  const projects = useResource<Project[]>('/projects');
  const agent = useResource<AgentStatus>('/agent');
  const [configs, setConfigs] = useState<ProjectConfig[]>(initial?.projects ?? []);
  const [conditions, setConditions] = useState<StopCondition[]>(
    initial?.stop_conditions ?? [{ kind: 'provider_limit' }, { kind: 'project_completed' }],
  );
  const previousTarget = useRef(usageTarget);
  useEffect(() => {
    const previous = previousTarget.current;
    if (
      usageTarget &&
      previous &&
      (previous.window_minutes !== usageTarget.window_minutes ||
        previous.limit_id !== usageTarget.limit_id)
    ) {
      setConditions((old) =>
        old.map((condition) =>
          condition.kind === 'usage' &&
          condition.window_minutes === previous.window_minutes &&
          (condition.limit_id || null) === previous.limit_id
            ? {
                ...condition,
                window_minutes: usageTarget.window_minutes,
                limit_id: usageTarget.limit_id || undefined,
              }
            : condition,
        ),
      );
    }
    previousTarget.current = usageTarget;
  }, [usageTarget?.window_minutes, usageTarget?.limit_id]);
  const [thresholdMode, setThresholdMode] = useState<'graceful' | 'hard'>(
    initial?.threshold_mode ?? 'graceful',
  );
  const [parallel, setParallel] = useState(initial?.parallel ?? true);
  const [initialized, setInitialized] = useState<string>();
  const action = useAction();
  const configuration = { configs, conditions, thresholdMode, parallel, draftContext };
  // Preparation is a new configuration, not edits to a saved Run or schedule.
  const draft = useUnsavedChanges(configuration, configuration, !!initial);
  // Apply the URL selection once after projects arrive without resetting edits on live updates.
  if (projects.data && !projects.loading && agent.data && initialized !== agent.data.name) {
    setInitialized(agent.data.name);
    if (
      initialized ||
      (initial?.configured_agent && initial.configured_agent !== agent.data.name)
    ) {
      setConfigs(
        (initialized ? configs : initial?.projects || []).map((config) => {
          const project = projects.data?.find((item) => item.id === config.project_id);
          return {
            ...config,
            model: project?.default_model || '',
            reasoning_effort: project?.default_reasoning_effort || 'medium',
          };
        }),
      );
      setConditions((old) =>
        old.map((condition) =>
          condition.kind === 'usage' ? { ...condition, limit_id: undefined } : condition,
        ),
      );
    }
    const project = projects.data.find((item) => item.id === selectedProject);
    if (!initialized && !initial && project) {
      const selected = [
        {
          project_id: project.id,
          model: project.default_model || '',
          reasoning_effort: project.default_reasoning_effort || '',
        },
      ];
      setConfigs(selected);
      draft.markSaved({ configs: selected, conditions, thresholdMode, parallel, draftContext });
    }
  }
  const toggleProject = (project: Project, checked: boolean) =>
    setConfigs((old) =>
      checked
        ? [
            ...old,
            {
              project_id: project.id,
              model: project.default_model || '',
              reasoning_effort: project.default_reasoning_effort || '',
            },
          ]
        : old.filter((item) => item.project_id !== project.id),
    );
  return (
    <form
      className="run-builder"
      onSubmit={(e) => {
        e.preventDefault();
        if (configs.length && conditions.length)
          void action.run(() =>
            onSubmit(
              {
                configured_agent: agent.data?.name,
                projects: configs.map((config) => ({
                  ...config,
                  reasoning_effort: config.reasoning_effort || 'medium',
                })),
                stop_conditions: conditions,
                parallel,
                threshold_mode: thresholdMode,
              },
              () => draft.markSaved(),
            ),
          );
      }}
    >
      <div className="builder-layout">
        <div className="builder-main">
          <section className="panel builder-projects">
            <div className="row between">
              <h2>
                <span className="step-number">1</span> Choose projects
              </h2>
              <span className="muted small">{configs.length} selected</span>
            </div>
            <ErrorNotice error={projects.error} />
            {!projects.data && <Loading />}
            {projects.data?.length === 0 && (
              <Empty
                title="Create a project first"
                action={
                  <Link className="button" href="/projects">
                    Go to projects
                  </Link>
                }
              >
                Projects keep their source code, environment, and progress between runs.
              </Empty>
            )}
            <div className="run-projects">
              {projects.data?.map((project) => {
                const config = configs.find((item) => item.project_id === project.id);
                const patch = (values: Partial<ProjectConfig>) =>
                  setConfigs((old) =>
                    old.map((item) =>
                      item.project_id === project.id ? { ...item, ...values } : item,
                    ),
                  );
                return (
                  <div className={`run-project ${config ? 'selected' : ''}`} key={project.id}>
                    <label className="checkbox project-select">
                      <input
                        type="checkbox"
                        checked={!!config}
                        onChange={(e) => toggleProject(project, e.target.checked)}
                      />
                      <span>
                        <strong>{project.name}</strong>
                        <span className="small muted clipped">{project.description}</span>
                      </span>
                    </label>
                    <Badge status={project.status} />
                    {config && (
                      <>
                        <ModelSelector
                          model={config.model}
                          effort={config.reasoning_effort}
                          onChange={patch}
                        />
                        <GitHubRunWarning id={project.id} />
                      </>
                    )}
                  </div>
                );
              })}
            </div>
            <label className="checkbox top-space">
              <input
                type="checkbox"
                checked={parallel}
                onChange={(e) => setParallel(e.target.checked)}
              />
              <span>Run projects in parallel</span>
            </label>
          </section>
          <div className="builder-timing">{children}</div>
        </div>
        <div className="builder-side">
          <StopConditionsEditor conditions={conditions} setConditions={setConditions} numbered />
          <section className="panel builder-policy">
            <h3>At the usage boundary</h3>
            <div className="threshold-options">
              <label className="checkbox">
                <input
                  type="radio"
                  name="threshold-mode"
                  checked={thresholdMode === 'graceful'}
                  onChange={() => setThresholdMode('graceful')}
                />
                <span>
                  <strong>Graceful stop</strong>
                  <span className="hint">
                    Save a checkpoint and settle current work. Up to 90 seconds to finish; may go
                    slightly over the limit.
                  </span>
                </span>
              </label>
              <label className="checkbox">
                <input
                  type="radio"
                  name="threshold-mode"
                  checked={thresholdMode === 'hard'}
                  onChange={() => setThresholdMode('hard')}
                />
                <span>
                  <strong>Hard limit</strong>
                  <span className="hint">
                    Interrupt as soon as the limit is observed. No extra model work. Provider usage
                    updates may arrive late.
                  </span>
                </span>
              </label>
            </div>
          </section>
        </div>
      </div>

      <UnsavedNotice dirty={draft.dirty} />
      <ActionNotice {...action} />
      <div className="run-submit">
        <p className="small muted">
          {configs.length} {configs.length === 1 ? 'project' : 'projects'} selected ·{' '}
          {thresholdMode === 'hard' ? 'Hard limit' : 'Graceful stop'}
        </p>
        <button className="primary" disabled={action.busy || !configs.length || !conditions.length}>
          {action.busy ? 'Saving…' : submitLabel} <Icon name="arrow" />
        </button>
      </div>
    </form>
  );
}

export function RunPage({ id }: { id: string }) {
  const run = useResource<Run>(`/runs/${id}`);
  const history = useResource<LiveEvent[]>(`/runs/${id}/events`);
  const usage = useResource<UsageWindow[]>('/usage');
  const { events, connected } = useEvents();
  const action = useAction();
  const [tab, setTab] = useState<'executions' | 'events'>();
  const [editingConditions, setEditingConditions] = useState(false);
  const log = useMemo(() => {
    const collected = [...(history.data ?? []), ...events.filter((event) => event.run_id === id)];
    const seen = new Set<string>();
    return collected
      .filter((event) => {
        const key = String(event.id || `${event.timestamp}-${event.type}-${event.message}`);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(-1000);
  }, [history.data, events, id]);
  if (!run.data)
    return (
      <>
        <ErrorNotice error={run.error} />
        {run.loading && <Loading />}
      </>
    );
  const data = run.data;
  const selectedTab = tab ?? (terminal.has(data.status) ? 'executions' : 'events');
  return (
    <>
      <Link href="/runs" className="back-link">
        ← Runs
      </Link>
      <PageTitle
        title={
          <>
            Run <code className="heading-id">{shortId(id)}</code>
          </>
        }
        actions={
          <>
            <Badge status={data.status} />
            {(data.status === 'queued' || data.status === 'running') && (
              <button
                className="secondary"
                disabled={action.busy}
                onClick={() => {
                  void action.run(
                    () => mutate(`/runs/${id}/stop`, 'POST', {}),
                    'Graceful stop requested. Active executions are wrapping up.',
                  );
                }}
              >
                Stop gracefully
              </button>
            )}
            {!terminal.has(data.status) && (
              <button
                className="danger"
                disabled={action.busy}
                onClick={() => {
                  void action.run(
                    () => mutate(`/runs/${id}/cancel`, 'POST', {}),
                    'Cancellation requested. Executions are shutting down.',
                  );
                }}
              >
                Cancel run
              </button>
            )}
          </>
        }
      />
      <ActionNotice {...action} />
      <ErrorNotice error={run.error} />
      <section className="panel run-meta">
        <dl className="facts horizontal">
          <div>
            <dt>Started</dt>
            <dd>{date(data.started_at)}</dd>
          </div>
          {data.finished_at && (
            <div>
              <dt>Finished</dt>
              <dd>{date(data.finished_at)}</dd>
            </div>
          )}
          <div>
            <dt>Execution</dt>
            <dd>{data.parallel ? 'Parallel' : 'Sequential'}</dd>
          </div>
          <div>
            <dt>Projects</dt>
            <dd>{data.executions.length}</dd>
          </div>
        </dl>
        {data.automation_occurrence_id && (
          <p className="small">
            Launched by{' '}
            <Link href={`/automation-occurrences/${data.automation_occurrence_id}`}>
              {data.automation_name || 'Automation'}
            </Link>
          </p>
        )}
        <div className="stop-chips">
          <span className="small muted">Stop policy</span>
          <span className="chip">
            {data.threshold_mode === 'hard' ? 'Hard limit' : 'Graceful stop'}
          </span>
          {data.stop_conditions.map((condition, index) => (
            <span className="chip" key={index}>
              {conditionLabel(condition)}
            </span>
          ))}
          {!terminal.has(data.status) && !data.cancel_requested && !editingConditions && (
            <button type="button" className="quiet" onClick={() => setEditingConditions(true)}>
              Edit stop conditions
            </button>
          )}
        </div>
      </section>
      {editingConditions && !terminal.has(data.status) && !data.cancel_requested && (
        <EditRunStopConditions run={data} close={() => setEditingConditions(false)} />
      )}
      {!!usage.data?.length && (
        <div className="run-usage">
          <UsageCards windows={usage.data} />
        </div>
      )}
      <nav className="tabs run-tabs" aria-label="Run sections">
        <button
          className={selectedTab === 'executions' ? 'active' : ''}
          onClick={() => setTab('executions')}
        >
          Executions & reports
        </button>
        <button
          className={selectedTab === 'events' ? 'active' : ''}
          onClick={() => setTab('events')}
        >
          Activity <span className={`status-dot ${connected ? 'online' : ''}`} />
        </button>
      </nav>
      {selectedTab === 'executions' ? (
        <div className="execution-list">
          {data.executions.map((execution) => (
            <section className="panel" key={execution.id}>
              <div className="row between wrap">
                <div>
                  <Link className="execution-title" href={`/projects/${execution.project_id}`}>
                    {execution.project_name || `Project ${shortId(execution.project_id)}`} ↗
                  </Link>
                  <p className="small muted">
                    {execution.model || 'Provider default model'} ·{' '}
                    {execution.reasoning_effort || 'Default reasoning'} · Started{' '}
                    {date(execution.started_at)}
                  </p>
                </div>
                <Badge status={execution.status} />
              </div>
              <ExecutionOutcome execution={execution} />
              {execution.checkpoint_from_execution_id &&
                execution.checkpoint_from_execution_id !== execution.id && (
                  <p className="small muted">
                    Checkpoint from a previous execution. This execution produced no new valid
                    report.
                  </p>
                )}
              {execution.report ? (
                <ReportView report={execution.report} />
              ) : (
                <p className="muted small">
                  {terminal.has(execution.status)
                    ? 'No final agent report was produced. Check the execution events for details.'
                    : 'The agent’s report will appear here when this execution ends.'}
                </p>
              )}
              {execution.thread_id && (
                <details>
                  <summary>Execution identifiers</summary>
                  <p className="mono tiny">
                    Execution: {execution.id}
                    <br />
                    {execution.agent === 'claude_code' ? 'Claude session' : 'Codex thread'}:{' '}
                    {execution.thread_id}
                  </p>
                </details>
              )}
            </section>
          ))}
        </div>
      ) : (
        <section className="panel activity-panel">
          <div className="row between">
            <h2>Activity</h2>
            <span className="tiny muted activity-connection">
              {connected ? 'Live' : !terminal.has(data.status) ? 'Reconnecting…' : 'Saved activity'}{' '}
              · {log.length} events
            </span>
          </div>
          <ErrorNotice error={history.error} />
          <ActivityTimeline events={log} executions={data.executions} />
        </section>
      )}
    </>
  );
}

function delayMilliseconds(value: string) {
  const match =
    /^(?:(?:start\s+(?:a\s+)?run\s+)?in\s+)?(\d+)\s*(m|min(?:ute)?s?|h|hours?|d|days?)$/i.exec(
      value.trim(),
    );
  const unit = match?.[2].toLowerCase()[0];
  const minutes = Number(match?.[1]) * (unit === 'd' ? 1440 : unit === 'h' ? 60 : 1);
  if (!Number.isSafeInteger(minutes) || minutes < 1 || minutes > 365 * 1440)
    throw new Error('Enter a delay between 1 minute and 365 days, such as 3h.');
  return minutes * 60_000;
}

const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function recurrence(cron: string) {
  const match = /^(\d{1,2})\s+(\d{1,2})\s+\*\s+\*\s+(\*|1-5|[0-7])$/.exec(cron.trim());
  const time = match ? `${match[2].padStart(2, '0')}:${match[1].padStart(2, '0')}` : '09:00';
  const day = match?.[3];
  return {
    time,
    frequency: day === '*' ? 'daily' : day === '1-5' ? 'weekdays' : day ? 'weekly' : 'custom',
    weekday: day && /^[0-7]$/.test(day) ? Number(day) % 7 : 1,
  };
}

export function scheduleTiming(schedule: Schedule) {
  if (schedule.run_at) return 'One-time run';
  const { frequency, time, weekday } = recurrence(schedule.cron);
  const label =
    frequency === 'custom'
      ? `Custom cron · ${schedule.cron}`
      : `${frequency === 'daily' ? 'Daily' : frequency === 'weekdays' ? 'Weekdays' : `Every ${weekdays[weekday]}`} at ${time}`;
  return `${label} · ${schedule.timezone}`;
}

function ScheduleFields({
  name,
  setName,
  cron,
  setCron,
  timezone,
  setTimezone,
}: {
  name: string;
  setName: (value: string) => void;
  cron: string;
  setCron: (value: string) => void;
  timezone: string;
  setTimezone: (value: string) => void;
}) {
  const { time, weekday, frequency: savedFrequency } = recurrence(cron);
  const [custom, setCustom] = useState(savedFrequency === 'custom');
  const frequency = custom ? 'custom' : savedFrequency;
  function setTiming(nextFrequency: string, nextTime = time, nextDay = weekday) {
    const [hour, minute] = nextTime.split(':').map(Number);
    setCron(
      `${minute} ${hour} * * ${nextFrequency === 'daily' ? '*' : nextFrequency === 'weekdays' ? '1-5' : nextDay}`,
    );
  }
  return (
    <div className="top-space">
      <label>
        Schedule name
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={200}
          placeholder="Recurring run"
        />
      </label>
      <div className="form-grid">
        <label>
          Repeat
          <select
            value={frequency}
            onChange={(e) => {
              const next = e.target.value;
              setCustom(next === 'custom');
              if (next !== 'custom') setTiming(next);
            }}
          >
            <option value="daily">Every day</option>
            <option value="weekdays">Weekdays</option>
            <option value="weekly">Every week</option>
            <option value="custom">Custom cron</option>
          </select>
        </label>
        {frequency === 'weekly' && (
          <label>
            Day of week
            <select
              value={weekday}
              onChange={(e) => setTiming(frequency, time, Number(e.target.value))}
            >
              {weekdays.map((day, index) => (
                <option value={index} key={day}>
                  {day}
                </option>
              ))}
            </select>
          </label>
        )}
        {frequency === 'custom' ? (
          <label>
            Cron expression
            <input
              className="mono"
              value={cron}
              onChange={(e) => setCron(e.target.value)}
              required
            />
            <span className="hint">Minute · hour · day · month · weekday.</span>
          </label>
        ) : (
          <label>
            Time
            <input
              type="time"
              value={time}
              onChange={(e) => {
                if (e.target.value) setTiming(frequency, e.target.value);
              }}
              required
            />
          </label>
        )}
        <label>
          Timezone
          <input
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
            required
            placeholder="Europe/Madrid"
          />
          <span className="hint">
            IANA timezone name. Scheduling follows local daylight saving time.
          </span>
        </label>
      </div>
    </div>
  );
}

export function SchedulesPage() {
  const schedules = useResource<Schedule[]>('/schedules');
  const [editing, setEditing] = useState<Schedule>();
  const action = useAction();
  return (
    <>
      <PageTitle
        title="Schedules"
        actions={
          <Link className="button primary" href="/prepare?scheduled=1">
            <Icon name="plus" /> New schedule
          </Link>
        }
      />
      <ActionNotice {...action} />
      <ErrorNotice error={schedules.error} />
      {editing ? (
        <ScheduleEditor key={editing.id} schedule={editing} close={() => setEditing(undefined)} />
      ) : !schedules.data ? (
        <Loading />
      ) : !schedules.data.length ? (
        <section className="panel">
          <Empty
            title="No schedules yet"
            action={
              <Link className="button" href="/prepare?scheduled=1">
                Prepare a scheduled run
              </Link>
            }
          >
            Set a time and reuse your run configuration.
          </Empty>
        </section>
      ) : (
        <div className="schedule-list">
          {schedules.data.map((schedule) => {
            const expired = !!schedule.run_at && new Date(schedule.run_at).getTime() <= Date.now();
            return (
              <section className="panel" key={schedule.id}>
                <div className="row between wrap">
                  <div>
                    <h2>{schedule.name}</h2>
                    <p className="small muted">{scheduleTiming(schedule)}</p>
                  </div>
                  <div className="row">
                    <Badge
                      status={
                        schedule.enabled
                          ? 'scheduled'
                          : schedule.run_at && schedule.last_run_at
                            ? 'triggered'
                            : expired
                              ? 'missed'
                              : 'paused'
                      }
                    />
                    {(schedule.enabled || !expired) && (
                      <button
                        disabled={action.busy}
                        onClick={() => {
                          void action.run(() =>
                            mutate(`/schedules/${schedule.id}`, 'PATCH', {
                              enabled: !schedule.enabled,
                            }),
                          );
                        }}
                      >
                        {schedule.enabled ? 'Pause' : 'Enable'}
                      </button>
                    )}
                    <button onClick={() => setEditing(schedule)}>Edit</button>
                    <button
                      className="quiet danger"
                      disabled={action.busy}
                      onClick={() => {
                        if (
                          window.confirm(
                            `Delete schedule “${schedule.name}”? Existing runs will remain.`,
                          )
                        )
                          void action.run(() => mutate(`/schedules/${schedule.id}`, 'DELETE'));
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </div>
                <dl className="facts horizontal">
                  <div>
                    <dt>{schedule.run_at ? 'Scheduled for' : 'Next run'}</dt>
                    <dd>
                      {schedule.run_at
                        ? date(schedule.run_at)
                        : schedule.enabled
                          ? date(schedule.next_run_at)
                          : 'Paused'}
                    </dd>
                  </div>
                  <div>
                    <dt>Last trigger</dt>
                    <dd>{date(schedule.last_run_at)}</dd>
                  </div>
                  <div>
                    <dt>Projects</dt>
                    <dd>{schedule.run_template.projects.length}</dd>
                  </div>
                </dl>
                <div className="stop-chips">
                  {schedule.run_template.stop_conditions.map((condition, index) => (
                    <span className="chip" key={index}>
                      {conditionLabel(condition)}
                    </span>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}

function localDateTime(value: string) {
  const instant = new Date(value);
  return new Date(instant.getTime() - instant.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

function ScheduleEditor({ schedule, close }: { schedule: Schedule; close: () => void }) {
  const [name, setName] = useState(schedule.name);
  const [cron, setCron] = useState(schedule.cron);
  const [timezone, setTimezone] = useState(schedule.timezone);
  const originalDate = schedule.run_at ? localDateTime(schedule.run_at) : '';
  const [runAt, setRunAt] = useState(originalDate);
  const timing = { name, cron, timezone, runAt };
  return (
    <>
      <div className="row between">
        <h2>Edit {schedule.name}</h2>
        <button
          onClick={() => {
            if (confirmDiscardChanges()) close();
          }}
        >
          Close editor
        </button>
      </div>
      <RunBuilder
        initial={schedule.run_template}
        draftContext={timing}
        submitLabel="Save schedule"
        onSubmit={async (template, saved) => {
          await mutate(`/schedules/${schedule.id}`, 'PATCH', {
            name: name.trim() || (schedule.run_at ? 'One-time run' : 'Recurring run'),
            ...(schedule.run_at
              ? runAt !== originalDate
                ? { run_at: new Date(runAt).toISOString(), enabled: true }
                : {}
              : { cron, timezone }),
            run_template: template,
          });
          saved();
          close();
        }}
      >
        <section className="panel">
          <h2>Timing</h2>
          {schedule.run_at ? (
            <div className="form-grid">
              <label>
                Schedule name
                <input value={name} onChange={(e) => setName(e.target.value)} maxLength={200} />
              </label>
              <label>
                Run at
                <input
                  type="datetime-local"
                  value={runAt}
                  onChange={(e) => setRunAt(e.target.value)}
                  required
                />
                <span className="hint">
                  Times are local. Choosing a new time schedules the run again.
                </span>
              </label>
            </div>
          ) : (
            <ScheduleFields {...{ name, setName, cron, setCron, timezone, setTimezone }} />
          )}
        </section>
      </RunBuilder>
    </>
  );
}

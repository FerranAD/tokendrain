import { useId } from 'react';
import { useResource } from './api';
import type { GitHubStatus, ProjectGitHub, Repository } from './types';
import { ErrorNotice, Link, Loading } from './ui';

export const emptyGitHub: ProjectGitHub = {
  repository_id: 0,
  repository_name: '',
  access_mode: 'pull_requests',
  allow_workflows: false,
  allow_actions_write: false,
  allow_secrets_write: false,
  allow_repository_admin: false,
};

const modeNames = {
  read_only: 'Read only',
  pull_requests: 'Pull requests',
  direct_write: 'Direct write',
};

const modeDescriptions = {
  read_only:
    'Read and clone the repository. Changes stay in the workspace and cannot be published to GitHub.',
  pull_requests:
    'Push feature branches and open pull requests. Updating the default branch requires a pull request.',
  direct_write:
    'Push directly to the default branch or use pull requests, subject to existing repository rules.',
};

export function GitHubFields({
  value,
  onChange,
  projectId,
}: {
  value: ProjectGitHub;
  onChange: (value: ProjectGitHub) => void;
  projectId?: string;
}) {
  const status = useResource<GitHubStatus>('/integrations/github');
  const repositories = useResource<Repository[]>(
    `/integrations/github/repositories${projectId ? `?exclude_project=${encodeURIComponent(projectId)}` : ''}`,
  );
  const listId = useId();
  const selected = repositories.data?.find((repo) => repo.id === value.repository_id);
  const writableUse = selected?.used_by?.find((use) => use.access_mode !== 'read_only');
  const blocked =
    writableUse?.access_mode === 'pull_requests'
      ? 'direct_write'
      : writableUse?.access_mode === 'direct_write'
        ? 'pull_requests'
        : undefined;
  return (
    <>
      <ErrorNotice error={status.error || repositories.error} />
      {!status.data ? (
        <Loading />
      ) : !status.data.configured ? (
        <div className="callout">
          Connect GitHub in <Link href="/settings">Settings</Link> before choosing a repository.
        </div>
      ) : (
        <>
          <label>
            Repository
            <input
              role="combobox"
              aria-autocomplete="list"
              list={listId}
              value={value.repository_name}
              placeholder="Search repositories…"
              required
              onChange={(event) => {
                const repo = repositories.data?.find(
                  (item) => item.full_name === event.target.value,
                );
                onChange({
                  ...value,
                  repository_name: event.target.value,
                  repository_id: repo?.id || 0,
                });
              }}
            />
            <datalist id={listId}>
              {repositories.data?.map((repo) => (
                <option key={repo.id} value={repo.full_name} />
              ))}
            </datalist>
          </label>
          {!repositories.loading && !repositories.data?.length && (
            <p className="small muted">
              No repositories available.{' '}
              <a href={status.data.installation_url}>Choose repositories on GitHub ↗</a>
            </p>
          )}
          {selected?.used_by?.map((use) => (
            <p className="small muted" key={use.project_id}>
              Used by {use.project_name} · {modeNames[use.access_mode]}
            </p>
          ))}
          <fieldset>
            <legend>Access</legend>
            {Object.entries(modeNames).map(([mode, label]) => (
              <label className="check-row" key={mode}>
                <input
                  type="radio"
                  aria-label={label}
                  name={listId + '-access'}
                  value={mode}
                  aria-describedby={`${listId}-${mode}-description`}
                  checked={value.access_mode === mode}
                  disabled={mode === blocked}
                  onChange={() =>
                    onChange({
                      ...value,
                      access_mode: mode as ProjectGitHub['access_mode'],
                      allow_workflows: mode === 'read_only' ? false : value.allow_workflows,
                      allow_actions_write: mode === 'read_only' ? false : value.allow_actions_write,
                      allow_secrets_write: mode === 'read_only' ? false : value.allow_secrets_write,
                      allow_repository_admin:
                        mode === 'direct_write' && value.allow_repository_admin,
                    })
                  }
                />
                <span>
                  <strong>{label}</strong>
                  <span className="hint" id={`${listId}-${mode}-description`}>
                    {modeDescriptions[mode as ProjectGitHub['access_mode']]}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>
          <p className="small muted">
            GitHub enforces these settings through GitHub App token permissions and, for Pull
            requests mode, branch rules—not just instructions to the agent.
          </p>
          {blocked && (
            <p className="small muted">
              Pull requests and Direct write cannot coexist for the same repository because PR-only
              protection applies to the repository as a whole.
            </p>
          )}
          {value.access_mode === blocked && (
            <ErrorNotice error="Choose a compatible access mode before saving." />
          )}
          <label className="check-row">
            <input
              type="checkbox"
              aria-label="Allow workflow file changes"
              aria-describedby={`${listId}-workflows-description`}
              checked={value.allow_workflows}
              disabled={value.access_mode === 'read_only'}
              onChange={(event) => onChange({ ...value, allow_workflows: event.target.checked })}
            />
            <span>
              <strong>Allow workflow file changes</strong>
              <span className="hint" id={`${listId}-workflows-description`}>
                Permit publishing edits to GitHub Actions workflows.
              </span>
            </span>
          </label>
          <label className="check-row">
            <input
              type="checkbox"
              aria-label="Allow GitHub Actions write access"
              aria-describedby={`${listId}-actions-description`}
              checked={value.allow_actions_write}
              disabled={value.access_mode === 'read_only'}
              onChange={(event) =>
                onChange({ ...value, allow_actions_write: event.target.checked })
              }
            />
            <span>
              <strong>Allow GitHub Actions write access</strong>
              <span className="hint" id={`${listId}-actions-description`}>
                Permit dispatching, rerunning, and canceling workflows. Requires Actions read and
                write permission on the GitHub App installation.
              </span>
            </span>
          </label>
          <label className="check-row">
            <input
              type="checkbox"
              aria-label="Allow managing GitHub Actions repository secrets"
              aria-describedby={`${listId}-secrets-description`}
              checked={value.allow_secrets_write}
              disabled={value.access_mode === 'read_only'}
              onChange={(event) =>
                onChange({ ...value, allow_secrets_write: event.target.checked })
              }
            />
            <span>
              <strong>Allow managing GitHub Actions repository secrets</strong>
              <span className="hint" id={`${listId}-secrets-description`}>
                Permit creating, replacing, and deleting repository secrets. Requires Secrets read
                and write permission on the GitHub App installation.
              </span>
            </span>
          </label>
          <label className="check-row">
            <input
              type="checkbox"
              aria-label="Allow repository administration"
              aria-describedby={`${listId}-admin-description`}
              checked={value.allow_repository_admin}
              disabled={value.access_mode !== 'direct_write'}
              onChange={(event) =>
                onChange({ ...value, allow_repository_admin: event.target.checked })
              }
            />
            <span>
              <strong>Allow repository administration</strong>
              <span className="hint" id={`${listId}-admin-description`}>
                Direct write only. Grants Administration and Environments write access on this
                repository, including changes to Actions settings, branch rules, deployment
                protections, and environment secrets. Requires both permissions on the GitHub App
                installation.
              </span>
            </span>
          </label>
          <ErrorNotice error={selected?.policy_error || value.policy_error || undefined} />
          {selected?.policy_error && (
            <p className="small muted">
              Pull requests access is unavailable until GitHub allows the required default-branch
              rule. Read only remains available. Direct write must be explicitly selected.
            </p>
          )}
        </>
      )}
    </>
  );
}

export function githubPayload(value: ProjectGitHub) {
  if (!value.repository_id) throw new Error('Choose an available GitHub repository.');
  return {
    repository_id: value.repository_id,
    access_mode: value.access_mode,
    allow_workflows: value.allow_workflows,
    allow_actions_write: value.allow_actions_write,
    allow_secrets_write: value.allow_secrets_write,
    allow_repository_admin: value.allow_repository_admin,
  };
}

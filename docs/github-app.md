# Connect GitHub

1. Open **Settings → GitHub → Connect GitHub**.
2. Confirm the suggested App name on GitHub, or choose your own name.
3. Choose the accounts and repositories where GitHub should install the App.
4. Back in tokendrain, choose a repository for a project and select **Read only**, **Pull requests**, or **Direct write**.

Tokendrain handles registration, encrypted credentials, repository discovery and permission narrowing. No private key uploads, personal access tokens, user OAuth authorization or webhooks are needed. An organization’s policy may require an organization owner to approve or install an App requesting repository administration access.

## Choose how the AI may write

| Access | What the autonomous VM can do |
| --- | --- |
| Read only | Inspect, clone and fetch the repository; cannot publish changes. |
| Pull requests | Push feature branches and open/update PRs. GitHub requires a PR to update the default branch. This is the default writable mode. |
| Direct write | Publish directly to the default branch when appropriate, or use PRs. Existing repository rules still apply. |

These settings are enforced through GitHub App token permissions and, for Pull requests mode, GitHub branch rules—not just instructions to the agent.

Enable **Allow workflow file changes** only when the project needs to publish GitHub Actions workflow edits. It is unavailable in Read only mode.

Enable **Allow GitHub Actions write access** in the project’s **GitHub** tab to dispatch workflows, including release rehearsals. This setting also permits other Actions write operations, such as rerunning or canceling workflows. It is off by default and is available in both writable modes.

For an existing GitHub App, open the App’s **Permissions & events** settings and set the **Actions** repository permission to **Read and write**. Approve the permission update for the installation if GitHub prompts you. Save the project setting and start a new Run. Configure any signing credentials required by the release workflow separately.

Enable **Allow managing GitHub Actions repository secrets** in the project’s **GitHub** tab when the agent needs to provision CI credentials. The permission is off by default and lets the agent create, replace, and delete Actions secrets in the attached repository. For an existing GitHub App, set **Secrets** to **Read and write** under **Permissions & events**, then approve the installation update if GitHub prompts you. Save the project setting and start a new Run.

For a first Android release, the agent can generate a fork-specific signing key and upload it under the repository secret names the release workflow expects. Keep a secure backup and reuse the same key for future APK updates. The workflow can use the stored secrets after the project’s permission is turned off. [GitHub repository secrets](https://docs.github.com/en/rest/actions/secrets#create-or-update-a-repository-secret)

Enable **Allow repository administration** in **Direct write** mode when the agent needs to enable Actions, create a protected deployment environment, or manage its secrets. This grants **Administration: write** and **Environments: write** on the attached repository, including authority to modify branch rules and deployment protections. For an existing GitHub App, check those two permissions under **Permissions & events** and approve any installation update GitHub requests. Enable **Allow GitHub Actions write access** as well if the agent should dispatch the workflow.

Turn off repository administration after setup to exclude these permissions from future runs. Previously issued tokens can remain valid until they expire. Keep organization-level policy in mind, since it can still restrict which workflows the fork may run.

Pull requests mode is enforced by GitHub. Tokendrain manages one shared `tokendrain: PR-only` ruleset per repository, targeting its current default branch regardless of its name. It requires pull requests, blocks force pushes and protects the default branch from deletion. Tokendrain requires zero approving reviews; your own rules can impose stronger requirements.

Human repository administrators can bypass tokendrain’s rule and push directly. Tokendrain’s PR-only ruleset has no App bypass entry. Host policy reconciliation manages only its own ruleset.

Projects sharing a repository can all use Pull requests, or all use Direct write. Those two writable modes cannot coexist for the same repository. Read only projects are compatible with either. Repository selection shows which other projects use it and disables the incompatible writable mode.

Tokendrain keeps protection while any project needs Pull requests. After the last such project changes access, disconnects or is deleted, it removes its own rule. If GitHub is unavailable, protection may remain until reconciliation succeeds. Writable Runs verify policy again before starting and at credential rotation boundaries; failure never silently grants Direct write.

## Private servers and Tailscale

Set `TOKENDRAIN_PUBLIC_URL` (or the NixOS module’s public URL option) to the address your browser uses to reach tokendrain, for example `https://tokendrain.example-tailnet.ts.net`. This configured address supplies GitHub’s return URLs. Tokendrain never builds them from a request’s Host header.

Your browser travels from tokendrain to GitHub and back to that private URL. GitHub needs no inbound network access to your machine. Tokendrain needs outbound HTTPS to GitHub’s API; webhook delivery is disabled.

## Host and VM authority

The App requests a permission ceiling that supports all three modes. Tokendrain’s trusted host uses its own policy token to manage PR-only protection. A VM receives repository administration authority only with the explicit project grant in Direct write mode.

App private keys stay encrypted on the host. App JWTs and policy tokens stay on the host. Each VM receives a distinct, short-lived token narrowed to its one repository and access mode. Tokens are injected only at runtime, rotated at safe boundaries, and stored by guestd in tmpfs credential files. The Git credential helper keeps tokens out of clone URLs; GitHub CLI receives `GH_TOKEN` and `GITHUB_TOKEN`. See [security](security.md) for storage and redaction limits.

## Recovery

Settings shows the connection name and repository count. **Manage repositories on GitHub** changes the installation selection; returning automatically refreshes available repositories.

Under **Advanced**, **Refresh repositories** retries discovery and policy reconciliation, **Reconnect GitHub** repeats registration, and **Disconnect GitHub** removes tokendrain’s rules and repository bindings before deleting host credentials. Reconnection creates a new App registration, preserves repository/access choices and discovers their new installations after you install it. The old App registration can be removed on GitHub after the new connection works.

If GitHub rejects PR-only protection, tokendrain shows the actionable reason and blocks writable Runs in that mode. GitHub rulesets are available for public repositories on Free plans and for private repositories on Pro, Team or Enterprise Cloud. Read only remains available; Direct write requires an explicit choice. Organization restrictions may also prevent enforcement. [GitHub ruleset availability](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets).

If a tracked rule was renamed, or a rule with tokendrain’s name exists without a tracked ID, tokendrain stops policy reconciliation rather than taking ownership of an unknown rule. Inspect the repository’s rules on GitHub and resolve that ambiguity before retrying.

Existing integrations created with the older raw-permission UI migrate to Read only. Choose a writable mode explicitly to enable publishing again.

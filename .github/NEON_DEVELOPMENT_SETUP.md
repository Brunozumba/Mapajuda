# Neon Development environment — GitHub Actions

The MapaAjuda repository uses two separate Neon projects:

| Environment | Neon project | Project ID | Purpose |
| --- | --- | --- | --- |
| Production | Mapajuda | `cold-voice-77058281` | Real application data |
| Development | MapaAjuda-Development | `summer-union-33195848` | PR previews and tests |

## Required GitHub secret

The PR branch workflow intentionally does **not** use the production Neon API key.

1. Open the Neon Console and select the organization that owns MapaAjuda.
2. Open **Settings → API keys → Create new**.
3. Choose **Project-scoped** (not Personal or Organization).
4. Select project **MapaAjuda-Development** (`summer-union-33195848`).
5. Name the key `github-actions-mapajuda-development`.
6. Copy the token when Neon displays it. It is shown only once.
7. Open GitHub repository **Settings → Secrets and variables → Actions → New repository secret**.
8. Create the secret named `NEON_DEV_API_KEY` and paste the token there.

The workflow uses the development project ID directly and only the `NEON_DEV_API_KEY` secret. Do not reuse the existing `NEON_API_KEY` secret: it may have broader account or organization access.

The GitHub Actions integration cannot create this project-scoped credential on your behalf in this repository. The available GitHub connection does not expose a repository-secret write operation, and the Neon connection does not expose API-key creation. The key must be created in the Neon Console and saved as a GitHub Actions Secret. Never paste the key into a chat, commit, issue, or workflow file.

Project-scoped API keys require Neon organization Admin permission. If the Project-scoped option is unavailable, stop and do not substitute a broad personal or organization key.

## Database bootstrap and verification

The application backend automatically creates `mapajuda_app_state` with an idempotent `CREATE TABLE IF NOT EXISTS` when it first connects to Neon. The Development project was independently checked with a real insert, read, and delete test; the test row was removed afterwards. The Production project was not modified. Before the first public Production use, configure its `NEON_DATABASE_URL`/`DATABASE_URL` in the actual hosting environment and verify the health and persistence flow there.

## Lifecycle

- Opening/reopening a same-repository PR creates `preview/pr-<number>-<branch>` in the development project.
- New commits on the PR refresh the same preview branch.
- Closing the PR deletes only that preview branch.
- Fork PRs do not receive the Neon credential.
- The workflow does not run migrations and never targets the production project.

## Free-plan guardrails

The Neon Free plan currently includes up to 100 projects, 10 branches per project, 100 compute-hours per project/month and 1 GB Postgres storage per project. Development preview branches are deleted when their PR closes. Monitor usage and keep the number of open PRs within the branch allowance.

## Real integration test (31 December 2026)

The GitHub Actions integration was validated end-to-end after configuring `NEON_DEV_API_KEY`:

- Temporary PR #2 triggered the workflow in GitHub Actions.
- Run #6 (create lifecycle) completed successfully. The credential check passed and the Neon action created the isolated preview branch in project `summer-union-33195848`.
- After PR #2 was closed, run #7 (delete lifecycle) completed successfully. The credential check passed and the Neon action deleted that preview branch.
- Final Neon inspection found only the permanent `development` branch in the Development project. The Production project still contains only its permanent `production` branch.
- PR #2 remains closed and was not merged. No production branch or data was modified by this test.

This confirms that the repository secret is available to GitHub Actions and that the configured key can perform the required branch lifecycle operations in the Development project. The key itself is never printed in workflow logs or documentation.

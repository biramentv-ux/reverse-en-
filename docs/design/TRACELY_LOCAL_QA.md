# Tracely Visual QA: local-only observability

The FarsT browser acceptance suite remains authoritative for UI pass/fail. Tracely is **optional** and does not replace CI.

## Supported workflow

1. Run `node scripts/browser-acceptance.mjs` with headless Chromium and inspect `output/browser-acceptance/`.
2. Run `node scripts/tracely-visual-bridge.mjs --report output/browser-acceptance/browser-acceptance.json --out output/browser-acceptance/tracely-visual-summary.json`. This creates **only a local redacted JSON**. No network request.
3. For an explicitly authorized localhost service, set `TRACELY_API=http://127.0.0.1:8000` and a project-scoped `TRACELY_KEY` environment variable, then append `--upload --verify`. The bridge posts OTLP/HTTP JSON to `/v1/traces` and **reads the trace back** from `/api/traces/{trace_id}` to prove persistence. Accepted HTTP 200 without read-back is *not proof of ingestion*.
4. The bridge only accepts loopback HTTP port 8000, does not print the token, and does not send audio, screenshots, user identity, track metadata, file paths, assertion details or test stack traces. Failed check names are represented only by stable truncated SHA-256 fingerprints. These are useful for grouping but not anonymization of known check names, so check names must not contain sensitive information.

## Storage safety on Windows / Docker Desktop

The upstream development docker-compose mounts `./.data/clickhouse` into `/var/lib/clickhouse`. A Windows NTFS bind mount may reject ClickHouse atomic directory renames with `Code: 1001, Permission denied`, even when `/health` returns 200. This makes accepted OTLP requests fail during async persistence.

For the local DyrakARMYS integration we use a **separate** `docker-compose.farst-local.yml` overlay in the **Tracely repository on the workstation**, which binds published ports to `127.0.0.1` and uses a Docker-managed Linux volume for ClickHouse. The original host directory is **retained unchanged**, not deleted, overwritten or automatically migrated. Switching volumes changes the *active* ClickHouse dataset: data previously stored in the old host path is not automatically visible. Restore/migrate existing data explicitly after a validated backup.

Production use must also replace development credentials, set genuine authentication, rotate keys, implement TLS and restrict network access. No public backend, remote access tunnel or GitHub Actions secret is configured by this integration.

## CI

- `design-contract.yml` runs static checks on the bridge.
- `browser-acceptance.yml` stores the redacted summary and screenshots in workflow artifacts.
- **No GitHub-hosted CI runner connects to local Tracely.** CI does not contain a token and does not send traces to the internet.
- A failed browser check remains a failed CI job, even if Tracely is offline or fails to ingest.

Next gate: verified persisted span in Tracely and manual review of absence of personal data.

# GM FARM Cloud Setup

The app is local-first. Until this deployment is completed, two phones do **not** share a central source of truth. Do not enter live partnership accounts on separate devices and assume they are synchronised.

## Required GitHub repository secrets

Open **Settings → Secrets and variables → Actions → New repository secret** in this repository and add:

- `CLOUDFLARE_API_TOKEN`: Cloudflare API token with Account permissions for Workers Scripts: Edit and D1: Edit (plus the account read permission required by Wrangler).
- `CLOUDFLARE_ACCOUNT_ID`: the Cloudflare account ID.
- `FARM_SYNC_PIN`: a unique, strong secret of at least 8 characters. Use a password manager; do not commit it or send it in chat.
- `CLOUDFLARE_WORKERS_SUBDOMAIN`: the account's workers.dev subdomain, without `.workers.dev`.

## Deploy

1. Create/sign in to the Cloudflare account and enable the workers.dev subdomain.
2. Add the four repository secrets above.
3. In GitHub Actions, run **Deploy Cloudflare Worker + D1 Cloud Backend**.
4. Confirm the workflow completes and the API health endpoint returns JSON.
5. In both phones, open **Money & Sync → IoT & Sync** and set the same Worker URL and same Farm PIN.
6. Run sync on phone 1, then phone 2. Verify the same test record appears on both devices before entering real transactions.

Expected Worker URL: `https://gavran-farm-api.<your-workers-subdomain>.workers.dev`.

## Sync behaviour and limitations

- Cloud sync requires a configured server URL and a non-empty Farm PIN.
- The Worker refuses protected API requests when `FARM_SYNC_PIN` is not configured; it no longer treats an absent secret as open access.
- Sync currently downloads a full farm snapshot rather than relying on client-clock timestamps. This avoids the previous incremental cursor bug where clock skew could permanently skip another phone's records.
- A successful sync must include a valid full snapshot. Media upload errors are surfaced instead of silently ignored.
- The PIN is a shared farm access secret, **not** individual partner identity or role-based authentication. The partner ledger and per-user audit permissions are a separate implementation phase and must not be represented as already available.
- Keep regular JSON backups until both devices have been tested against the live cloud database.

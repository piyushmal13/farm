# Free-Tier Cloud Infrastructure (Terraform)

Provisions 100% free-tier Cloudflare resources for Gavran Farm OS:
- **D1 SQLite Database** (`gavran-farm-db`): 5 GB storage, 5M reads/day, 100k writes/day free forever.
- **Cloudflare Worker** (`gavran-farm-api`): 100,000 requests/day free forever + optional `FARM_SYNC_PIN` security header.
- **Cloudflare Pages** (`gavran-farm-web`): Unlimited static bandwidth for iOS/Android PWA.

## Deploy with Terraform
```bash
npm install
npx esbuild worker/index.ts --bundle --format=esm --outfile=dist-worker/index.js
cd infra/terraform
terraform init
terraform apply \
  -var="cloudflare_api_token=$CLOUDFLARE_API_TOKEN" \
  -var="cloudflare_account_id=$CLOUDFLARE_ACCOUNT_ID" \
  -var="farm_sync_pin=YOUR_SECRET_PIN"
```
Then apply `worker/schema.sql` once to D1:
```bash
npx wrangler d1 execute gavran-farm-db --remote --file=worker/schema.sql
```

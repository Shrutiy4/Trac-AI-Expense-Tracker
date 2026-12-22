# Single-host container deployment

This is a production-style starting point for one host. It runs one Node process that serves the built React application, API routes, and the current Mongo-backed receipt/CSV workers. MongoDB stays on a private Docker network. Receipt images and queued CSV job files use a named persistent volume. A separate TLS reverse proxy on the host should send traffic to `127.0.0.1:5001`.

This setup is not multi-host worker infrastructure. Do not increase app replicas: different containers would not share the local upload volume/worker assumptions. Use shared object storage and separately managed workers before scaling ingestion horizontally. Docker volumes also do not replace off-host database and file backups. The root `.dockerignore` keeps local environment files, uploads, dependency folders, tests, and repository metadata out of the image build context; runtime secrets are supplied through Compose environment configuration.

## Prepare secrets and public origin

Copy `.env.production.example` to `.env.production` and replace every placeholder. `.env.production` is ignored by Git. Generate independent URL-safe random values for the Mongo root password, application database password, `JWT_SECRET`, and `IDEMPOTENCY_SECRET`; do not reuse them. For example, `openssl rand -hex 32` produces URL-safe hex. Keep the two application secrets at least 32 characters. Set `CORS_ORIGINS` to the exact public browser origin, without a path. Keep `TRUST_PROXY_HOPS` equal to the number of trusted reverse proxies between the browser and this container; the sample assumes one host proxy.

`MONGO_URI` must use the least-privilege `trac_app` user, target the `trac` database, and authenticate against that database. The example password uses URL-safe characters. If you choose characters reserved in a MongoDB URI, percent-encode the username/password components.

## First deployment

1. Review the Dockerfile, Compose config, and migration requirements. Back up existing data and resolve any migration conflicts before switching application versions.
2. Start MongoDB and wait for its health check:

   ```sh
   docker compose --env-file .env.production up -d mongo
   ```

   For a new empty Mongo volume, the official Mongo image runs [`deploy/mongo-init.js`](../deploy/mongo-init.js) on first initialization. It creates the `trac_app` user with `readWrite` on `trac`; the separate bootstrap user remains root. Mongo init scripts do not rerun for an existing data volume. If the database already exists, create/verify the least-privilege app user through your database administration process before using this Compose file.

3. Build the single app image:

   ```sh
   docker compose --env-file .env.production build app
   ```

4. Run the backup-required migrations before starting the new application. Resolve duplicate username/email/category/group keys rather than deleting or merging user data automatically. With MongoDB running, invoke the migrations in order:

   ```sh
   docker compose --env-file .env.production run --rm app npm run migrate:user-identities --prefix backend
   docker compose --env-file .env.production run --rm app npm run migrate:category-index --prefix backend
   docker compose --env-file .env.production run --rm app npm run migrate:expense-currency --prefix backend
   docker compose --env-file .env.production run --rm app npm run migrate:group-index --prefix backend
   docker compose --env-file .env.production run --rm app npm run migrate:goal-currency --prefix backend
   docker compose --env-file .env.production run --rm app npm run migrate:income-indexes --prefix backend
   docker compose --env-file .env.production run --rm app npm run migrate:expense-indexes --prefix backend
   docker compose --env-file .env.production run --rm app npm run migrate:ingestion-source-indexes --prefix backend
   docker compose --env-file .env.production run --rm app npm run migrate:attention-indexes --prefix backend
   docker compose --env-file .env.production run --rm app npm run migrate:schema-indexes --prefix backend
   ```

   Run each migration before starting the new app version. The final schema-index pass explicitly creates every index declared by the current Mongoose models, including receipt/CSV worker indexes, goal and refresh-session indexes, and idempotency/deduplication constraints. Production API startup has `autoIndex` disabled, so it will not build indexes implicitly. Resolve duplicate-key/index-option errors before app startup; never drop conflicting financial records to make a migration pass. Migration details and query-plan guidance are in [`backend/scripts/README.md`](../backend/scripts/README.md).

5. Start the application and verify both container health checks:

   ```sh
   docker compose --env-file .env.production up -d app
   docker compose --env-file .env.production ps
   curl --fail http://127.0.0.1:5001/health/ready
   ```

   Configure the host reverse proxy to terminate TLS and proxy to `127.0.0.1:5001`. The app binds only to loopback; MongoDB has no published host port. Preserve the `X-Forwarded-For` chain and set the exact trusted proxy count. Confirm `CORS_ORIGINS` matches the HTTPS browser origin.

## Runtime and operational limits

- The app image runs as the non-root Node user, drops Linux capabilities, uses a read-only root filesystem, and gives `/tmp` a bounded in-memory filesystem for multipart staging. Persistent worker files live under the `uploads` volume.
- Receipt OCR requires outbound network access to Mindee when configured; AI explanations require outbound access to OpenRouter when configured. MongoDB is attached only to the private network; the app also joins an egress network for optional external providers.
- `docker compose down` preserves named volumes. `docker compose down -v` deletes MongoDB and upload data; do not use it for routine deployment. Establish encrypted off-host backups and test restores before production use.
- Logs go to container stdout/stderr. No log aggregator, error-tracking service, or alerting is included.
- The Compose Mongo deployment is a single node, not a high-availability replica set. Production database availability, replica-set configuration, backup retention, restore drills, TLS policy, and secrets management must be selected for the hosting environment.
- The image uses major-version base-image tags. Pin reviewed image digests for a controlled release and rebuild on a security patch schedule.
- CI verifies unit/integration tests, frontend lint, the frontend build, and a production Docker image build; it does not publish or deploy this image. Automated CD remains future work.

## Release gate from the 2026-12-12 validation pass

The backend was upgraded to Mongoose 9.13.4 to replace the vulnerable MongoDB Node.js driver versions pulled by Mongoose 7. The migration was validated with all 178 backend tests against a disposable local MongoDB 7 instance. Frontend tests, lint, and production build also passed. A fresh `npm audit --prefix backend --audit-level=high` reports no high or critical findings; it reports three moderate findings in the development-only benchmark chain (`autocannon` → `hyperid` → `uuid`). npm offers a fix only by moving to autocannon 9 with a breaking change, so that toolchain needs a deliberate compatible upgrade or replacement. Re-run audits after dependency changes.

# Deployment

See [the deployment guide](docs/DEPLOYMENT.md) for configuration, index migrations, backup and rollback instructions. Docker Compose builds the frontend and backend into one application image and runs MongoDB on a private network.

Copy `.env.production.example` to a private environment file and replace placeholders with distinct random values. Configure the public HTTPS origin, proxy hop count, persistent storage and optional AI/OCR provider credentials. Use the same application database credentials in the Mongo URI and initialization variables. Do not reuse test credentials.

Run `docker compose --env-file .env.production config --quiet` to validate configuration without printing values. Start with `docker compose --env-file .env.production up -d --build`. Check `docker compose --env-file .env.production ps` and the application’s `/health/live` and `/health/ready` endpoints. Follow the index migration procedure in the linked guide on a backed-up database before serving real traffic.

A fresh isolated local Compose build and startup passed liveness and readiness checks. A synthetic local backup and restore also succeeded. Public hosting, HTTPS, hosted restoration and external provider operation in the container remain unverified. Do not expose the service to real users before completing the outstanding review in the readiness report.

## Private staging operations

The [Milestone 4 report](reports/release_hardening/final_readiness_report.md) records a successful synthetic local backup/restore drill. It does not validate a hosted backup service. Keep encrypted off-host backups of MongoDB and the upload volume, assign retention and rehearse recovery into a separate empty database. Preserve the source database during recovery.

Monitor `/health/live` for process liveness and `/health/ready` for MongoDB and worker startup state. Collect structured container stdout/stderr and monitor request failures, worker failures and provider timeouts. Readiness does not check external AI or OCR availability.

For a rollback, stop traffic, retain the current volumes and logs, deploy the previously validated image and check compatibility with the current schema. Restore only to a separate database after operator review if data recovery is required. Verify health and synthetic smoke journeys before resuming traffic. Agree on retention and deletion periods with the data owner before collecting real records.

For an incident, record the time and affected service, check readiness and recent structured errors, isolate the failing dependency, and preserve evidence without copying financial records into tickets. Escalate to the designated operator. Hosting, alerting and on-call ownership remain staging decisions.

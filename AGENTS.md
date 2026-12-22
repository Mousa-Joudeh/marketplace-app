# AGENTS.md

## Architecture and scope

- `backend/` provides a Laravel 12 REST API using Eloquent and XAMPP MariaDB 10.4.32. `frontend/` uses React, Vite, Tailwind CSS, and shadcn/ui.
- Keep business rules in the backend. The frontend presents data, manages UI state, and consumes API contracts. It may guide users through actions, while the API enforces eligibility and authorization.
- Inspect either side as needed. Modify only the side and files explicitly approved for the task. Treat the frontend as read-only during backend-only work.
- Preserve existing API contracts, identifiers, and saved preferences unless the approved change requires otherwise.
- Use the official [Laravel 12 documentation](https://laravel.com/docs/12.x) as the primary Laravel reference. Use official starter kits when appropriate.

## Code and API design

- Apply SOLID, Single Responsibility, clean code, and secure-by-design principles. Keep controllers thin, validate requests at the boundary, and keep business logic in focused actions or services.
- Prefer the smallest correct implementation that satisfies the approved requirements.
- Reuse existing models, scopes, services, UI components, and documentation. Keep shared business rules and metric definitions in one place.
- Validate and bound input. Authorize requests and record access server-side. Recheck eligibility when committing state-changing actions.
- Use explicit writable and response fields. Exclude credentials, authentication secrets, unnecessary personal data, and internal exception details from API responses and logs.
- Use transactions for related writes and required audit events. Use constraints and consistent lock ordering where concurrency can violate an invariant. Verify rollback and conflicting updates where relevant.
- Use Eloquent ORM for database access. Use raw SQL only when technically necessary and explicitly approved.
- Run search, filtering, sorting, aggregation, and pagination in the database. Bind values, escape literal search wildcards, allowlist sort fields, and use stable ordering with a tie-breaker.
- Avoid N+1 queries and unbounded payloads. Add indexes only for measured query patterns after checking existing indexes and execution plans.
- Preserve UTC storage conventions and explicit reporting timezones. Keep drill-down filters aligned with the records counted by the metric.

## Approval, Git, and secrets

- Obtain explicit approval for the exact file scope before creating or modifying files. Request approval before expanding scope, including configuration, dependencies, schema, or frontend changes.
- Check the current branch and working tree. Preserve user changes and untracked files, including `Marketplace_Backend_Documentation.md`.
- Keep changes and commits focused. Review the diff and stage only approved paths. Stage, commit, push, merge, or otherwise change Git state only when authorized.
- Keep credentials, `.env` files, database dumps, and temporary artifacts out of Git. Use local prompts or approved secret storage for credentials.

## Database safety

- Use XAMPP MariaDB 10.4.32 at `127.0.0.1:3306`, with `capture` for development and `capture_test` for testing. Before any database write, verify the engine, host, port, database name, and account scope.
- Use the isolated test database for authorized database-writing tests and benchmarks. Never use it as the development database.
- Obtain separate approval before changing development data or schema, applying migrations, or changing indexes or database configuration.
- Follow the clean migration strategy. Use a new creation migration for new tables. Amend an original creation migration only for explicitly approved, disposable schemas. Use a forward migration for deployed schemas.
- Require a verified backup and rollback procedure before development cutover. Never reset, truncate, or destructively recreate a database without separate explicit authorization.
- Use clearly owned fixtures and clean up only records created by the current test or benchmark. Preserve foreign keys and production audit behavior.

## Testing and efficiency

- Run targeted tests during development and full regression before release. Add focused coverage for changed behavior, security boundaries, and concurrency or rollback where relevant.
- Run backend tests serially with `php artisan test` from `backend/`. Keep test configuration uncached and credentials in the ignored `backend/.env.testing`. Use only the test account restricted to `capture_test`.
- Verify integrated APIs through their normal entry points when required. Mock external AI calls in automated tests. Live or paid requests require separate approval.
- Clearly distinguish verified facts from assumptions. Never fabricate metrics, data, or test results.
- Inspect only relevant files. Reuse prior findings and avoid repeating repository-wide assessments or established project requirements.
- Avoid unnecessary abstractions, refactors, and formatting churn. Keep plans, explanations, and reports concise.
- Run verification proportional to the change. Report actual results and remaining limits. Stop when the acceptance criteria are satisfied.

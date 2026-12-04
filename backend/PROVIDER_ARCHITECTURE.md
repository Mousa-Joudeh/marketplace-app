# Capture Provider Backend Architecture

This document describes engineering boundaries for the approved [Provider requirements](PROVIDER_REQUIREMENTS.md). The [API plan](PROVIDER_API.md) owns operation contracts and [future work](../FUTURE_WORK.md) owns deferrals and release gates.

## Verified baseline

Provider preparation P1–P5 completed at `61e5189` with 33 existing migrations and a full regression of 95 tests and 1,931 assertions. Provider API routes, policies and workflows in this document are **Planned**. The existing API registers shared user access and Admin routes. Shared Fortify registration and password-reset submissions, Sanctum SPA middleware, active-account middleware, Admin review and activity events are **Implemented**. Fortify email verification is disabled in the baseline, and the current User model does not implement the Laravel email-verification contract. The standalone Provider registration, verification intake and Provider guards require implementation and approval of exact scope.

## Laravel structure

| Layer | Single responsibility |
| --- | --- |
| Route file | **Planned.** Register Provider routes in a dedicated file integrated with existing API routing under `/api/provider`. Keep existing route names, prefixes, middleware, and Admin contracts stable. |
| Middleware | Authenticate through the existing Sanctum/Fortify session flow. Enforce active account, verified email, Provider role and approval at the appropriate route group. Give onboarding limited access per the API access states. |
| Controllers | Translate the HTTP request to a validated action or query and return an explicit resource or response. |
| Form Requests | Authorize or delegate to a policy and validate bounded field, upload, filter and sort inputs. Reject fields outside the approved writable contract. |
| Actions | Execute one business operation and own its transaction, state changes and required audit event. Recheck eligibility and ownership before committing. |
| Services | Hold reusable business rules and read computations, such as readiness, eligibility, scheduling conflict checks and metric definitions. Extract genuinely shared behavior from existing implementation only when approved. Provider code must not depend on Admin controllers. |
| Policies | Authorize each protected operation and ownership relationship, including child records reached through their authorized parent. |
| Eloquent models and scopes | Express relationships, casts and query scopes. Use explicit assignments and mass-assignment protection. Use Eloquent directly without a duplicative repository layer. |
| API Resources | Serialize allowlisted public or private fields appropriate to the caller. Exclude credentials, auth internals, verification paths, private notes and unrelated personal data. |

Apply SOLID and Single Responsibility with one clear responsibility per file. Reuse verified functionality before adding classes. Keep business rules and authorization server-side. Frontend guidance and preferences cannot grant access. Avoid unnecessary source files or indirection.

### Proposed folder and naming conventions

This is a proposed layout for approval before implementation. Create a folder or file only when the milestone needs it.

| Proposed location under `backend/` | Naming and responsibility |
| --- | --- |
| `routes/provider.php` | Dedicated Provider API routes. Use the existing API integration point and consistent `provider.` route names. |
| `app/Http/Controllers/Provider/` and `app/Http/Requests/Provider/` | Resource or use-case controllers and intent-specific Form Requests, such as `ProviderProfileController` and `UpdateProviderProfileRequest`. |
| `app/Actions/Provider/` and `app/Services/Provider/` | Verb-led actions for writes, such as `SubmitProviderApplication`, and domain-named services for shared rules or reads. Keep truly shared behavior outside a Provider-only namespace where approved. |
| `app/Http/Resources/Provider/` | Explicit Provider response projections with a `Resource` suffix. |
| `app/Policies/` and `app/Http/Middleware/` | Model-oriented `Policy` classes and guard middleware named for the condition enforced. Reuse applicable guards and policies. |
| `app/Models/` | Reuse existing Eloquent models and relationships. Keep model names singular and do not create Provider-specific copies of shared records. |
| `tests/Feature/Provider/` and `tests/Unit/` | Feature tests by Provider capability and focused unit tests for rules where useful, both with a `Test` suffix. |

Use PascalCase for class and file names, camelCase for PHP methods, and resource-oriented route names consistent with the existing API. The exact source files and contracts remain subject to milestone approval.

## Security, data integrity and reuse

- Scope Eloquent queries by authenticated Provider identity, then authorize the action and record. Derive ownership server-side and never accept role, approval, ownership or publication changes from a Provider payload. Use safe errors for missing or foreign records. Apply database search, filtering, stable sorting and bounded pagination where needed. Bind values, escape literal search wildcards, allowlist sorts, add a stable tie-breaker, and eager-load only needed relationships.
- Store verification evidence on private storage. Download through an authorized response with explicit role and ownership checks. Validate file content, type and size server-side, generate storage keys, and never expose underlying object paths. Settle evidence types, retention, upload cleanup and read auditing before implementation.
- Use transactions for required audit and related writes. Use constraints and consistent lock ordering for competing state changes. Lock and recheck eligibility and conflicts when accepting bookings, including all relevant package resources. Define a lock strategy that also handles empty conflict ranges before implementation. Keep publication demotion and nested mutations atomic. Preserve history and handle file/database failure cleanup explicitly.
- **Verified reuse boundaries.** Existing `ReviewProvider` commits the approval status and activity event together. It writes the reason to a separate, best-effort log after commit. The approved atomic reason requirement therefore needs a verified persistence contract and explicit approval for any Admin change. `UpdateCatalogStatus` implements Admin publication for Space, Service and Package and checks account/provider eligibility. It does not establish Provider-edit demotion, full readiness or independent Equipment publishing. Existing resources are candidates for shared rules after compatibility review.
- **Verified schema candidates.** `provider_profiles` is linked to a user. `provider_portfolio_items` supports media references and types, which leaves external-link validation and format to confirm. `package_items` links resources and supports quantity and duration. `availabilities` supports provider and space/service/package references, weekly-open and date-based entries. This does not establish equipment-specific calendars, a recurrence engine or remote capacity. Booking message rows support an attachment reference and `read_at`. Delivery rows support uploads, external links and prior delivery relationships. Review rows support one reply with a timestamp. Payment evidence fields and AI session/subscription models exist. These schemas do not prove the corresponding Provider endpoints or financial workflows.
- Reuse activity events where the event and actor scopes fit. Preserve audit history and foreign keys. Never log sensitive documents, tokens, credentials or internal exception details. Use UTC storage and explicit Asia/Amman business-time calculations for scheduling, reporting and drill-downs.
- **Eloquent-first data access.** Use Eloquent models, relationships and scopes for production data access. Keep constraints, aggregation and pagination in the database. Production raw SQL is an exception only when technically necessary and explicitly approved. Document why Eloquent is insufficient, bind values, preserve ownership rules and verify the query on the reference MySQL version before use.
- **Evidence-driven indexes.** Review existing indexes and execution plans against a measured query pattern before proposing an index. Capture representative plan and performance evidence and check write cost and redundancy. Adding, changing or dropping an index is a schema change that requires exact approval and an approved forward migration for deployed schemas.
- **Requires Approval.** No new database tables within the Provider scope. Existing-column additions or changes require exact approval and a forward migration for deployed schemas. Preserve API contracts and saved preferences. Admin changes, new dependencies, raw SQL exceptions and database actions outside the isolated test scope require applicable approval. Follow repository backup, rollback and migration rules.

## Testing and local environment

Use Laravel Feature Tests for API behavior, negative authorization, cross-provider ownership and validation, with unit tests for rules where useful. Use the Oracle MySQL integration environment for locking, rollback, audit consistency, concurrency and fixture cleanup. Run targeted tests while developing and the full suite including Admin regressions before release. Mock external AI and use fake mail in tests. Verify approved endpoints through Postman using the normal authentication and CSRF flow. Use Tinker or temporary diagnostics when useful and remove temporary debugging code before delivery.

### Mandatory milestone quality gates

- Confirm approved file scope and acceptance criteria, then review the final diff for compatibility, security and unintended changes.
- Pass targeted Feature Tests for normal behavior, negative authorization, ownership isolation and validation. Exercise transaction rollback, audit and competing writes on Oracle MySQL when the milestone changes those invariants.
- Verify changed API contracts through their normal entry points in Postman. Confirm response and error shapes, role and ownership boundaries, and any pagination or filter behavior that applies. Capture results without secrets or private data.
- Pass the full serial backend regression suite, including Admin coverage, against the verified isolated test database. Verify fixture cleanup and remove temporary diagnostics. Record test results and unresolved approval or release gates before marking the milestone complete.

| Component | Verified runtime |
| --- | --- |
| PHP and Composer | PHP 8.2.12 and Composer 2.11.1 |
| Laravel, Fortify, Sanctum | 12.74.0, 1.44.0 and 4.5.0 |
| PHPUnit | 11.5.58 |
| Database | Oracle MySQL 8.0.46 on Provider loopback port `33319`, with `marketplace_app_provider_dev` and `marketplace_app_provider_test` and separate schema-scoped accounts |

The development profile is private and gitignored. Load the private test profile in a fresh PowerShell session from the Provider worktree's `backend` directory, then verify the effective Laravel/PHPUnit connection before running database-writing tests. Close the session before returning to development so test variables do not carry over.

```powershell
. ./storage/app/private/provider-mysql/use-test-env.ps1
# Verify the effective test connection and grants before running PHPUnit.
php vendor/bin/phpunit --do-not-cache-result
```

Verify the engine/version, loopback host, port, schema, server UUID and schema-scoped permissions. The private profile specifies the independently approved port, database name and server UUID for concurrency tests. A worker must connect to that same instance and schema through a distinct session. Use the test schema only for tests or authorized benchmarks. Clean up only owned fixtures. Local profiles, generated dependencies, app keys and secrets stay out of Git and reports. See [Laravel authorization](https://laravel.com/docs/12.x/authorization), [validation](https://laravel.com/docs/12.x/validation) and [database transactions](https://laravel.com/docs/12.x/database#database-transactions).

## Git workflow and implementation roadmap

Protect `main` and use isolated worktrees and focused feature branches. Get exact file-scope approval before implementation and record meaningful commits after verified milestones. The user manually stages, commits, pushes, opens PRs and merges. Preserve unrelated worktrees and avoid direct pushes to `main`.

| Approved branch | Milestone scope |
| --- | --- |
| `feature/provider-identity-profile` | Phases 3–4, identity, authentication and profile |
| `feature/provider-catalog-scheduling` | Phases 5–6, catalog and scheduling |
| `feature/provider-booking-finance` | Phases 7–8, booking operations and finance |
| `feature/provider-business-intelligence` | Phases 9–10, reviews, notifications, Command Center and AI |
| `chore/provider-release` | Phase 11, release verification |

| Phase | Scope |
| --- | --- |
| 3 | Provider Identity and Authentication |
| 4 | Provider Profile |
| 5 | Catalog Management |
| 6 | Availability and Scheduling |
| 7 | Booking Operations |
| 8 | Finance |
| 9 | Reviews and Notifications |
| 10 | Business Command Center and AI |
| 11 | Release Verification |

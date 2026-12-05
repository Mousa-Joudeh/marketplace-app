# Capture Provider Backend Architecture

The [Provider requirements](PROVIDER_REQUIREMENTS.md) define product rules. The [API reference](PROVIDER_API.md) owns the shipped contract, and [future work](../FUTURE_WORK.md) owns deferrals and release gates.

## Baseline and scope

M1–M4 landed through 9049f19. M5 uses feature/provider-release-readiness for the integration review and release evidence. The shared Fortify and Sanctum flows, Admin interfaces, and the existing schema are integration boundaries. Any source, schema, dependency, configuration or frontend change requires exact file approval.

## Laravel structure

| Layer | Single responsibility |
| --- | --- |
| Route file | Provider routes are registered in the dedicated API route file. Keep existing route names, prefixes, middleware, and Admin contracts stable. |
| Middleware | Authenticate through the existing Sanctum/Fortify session flow. Enforce active account, verified email, Provider role and approval at the appropriate route group. Give onboarding limited access per the API access states. |
| Controllers | Translate the HTTP request to a validated action or query and return an explicit resource or response. |
| Form Requests | Authorize or delegate to a policy and validate bounded field, upload, filter and sort inputs. Reject fields outside the approved writable contract. |
| Actions | Execute one business operation and own its transaction, state changes and required audit event. Recheck eligibility and ownership before committing. |
| Services | Hold reusable business rules and read computations, such as readiness, eligibility, scheduling conflict checks and metric definitions. Extract genuinely shared behavior from existing implementation only when approved. Provider code must not depend on Admin controllers. |
| Policies | Authorize each protected operation and ownership relationship, including child records reached through their authorized parent. |
| Eloquent models and scopes | Express relationships, casts and query scopes. Use explicit assignments and mass-assignment protection. Use Eloquent directly without a duplicative repository layer. |
| API Resources | Serialize allowlisted public or private fields appropriate to the caller. Exclude credentials, auth internals, verification paths, private notes and unrelated personal data. |

Apply SOLID and Single Responsibility with one clear responsibility per file. Reuse verified functionality before adding classes. Keep business rules and authorization server-side. Frontend guidance and preferences cannot grant access. Avoid unnecessary source files or indirection.

## Security, data integrity and reuse

| Boundary | Controls at the M5 baseline |
| --- | --- |
| Shared authentication and lifecycle | Sanctum/Fortify sessions and CSRF protect the first-party API. Active account, Provider role, email verification and approval gates apply by route. Profile and portfolio visibility preserve the legacy exception. Suspension revokes sessions and pending MFA challenges. Reset redemption consumes the token and revokes sessions atomically. |
| Provider onboarding and Admin decisions | The application holds fixed private evidence under the Provider profile. Submission freezes the revision. Admin evidence reads check the current pending revision, verify bytes and record access. Review locks the profile and rechecks the account, revision and evidence. The decision, reason and activity event commit together. |
| Catalog and scheduling | Provider writes and Admin publication coordinate on the Provider profile lock. Publication readiness, dependent demotion and archival checks preserve live catalog integrity and historical bookings. The same profile lock protects availability edits and confirmation, including empty conflict ranges. Booking acceptance then locks the booking and item snapshots, rechecks selected resources, and records the transition and audit together. |
| Booking files and review moderation | Messages, replies, deliveries and files are scoped through owned bookings. Same-booking checks protect related records, and writes recheck ownership and eligibility under lock. Message retries compare content and delivery versions remain intact. Staged files are cleaned up on failed writes. Admin moderation and Provider replies coordinate on the review row lock. |
| Reporting and AI | Finance, analytics and CSV share the booking-value population. Queries scope ownership, validate filters, bound payloads and use a stable sort. UTC instants are interpreted with Asia/Amman business dates. Advisory AI scopes evidence to the caller, uses one eligible active trial row, reserves quota atomically and keeps booking value out of the upstream prompt. |

Reuse Eloquent relations, scopes and the existing audit model. Keep private storage paths, credentials, tokens, personal data and internal errors out of responses and logs. Retain generic errors and explicit resource projections. Before proposing an index, measure the relevant query and inspect its existing execution plan. Database changes require scoped approval and an approved forward migration where applicable.

## Verification

- M5 full serial regression on Oracle MySQL 8.0.46 passed **172 tests and 3,066 assertions**, including Provider and Admin authorization, concurrency and rollback. The first attempt hit test storage permissions. Owned fixtures from that attempt were removed before the successful rerun with test storage access. GD was enabled for the test process and its workers using a temporary PHP configuration.
- The Postman collection run through Newman passed **13 HTTP requests and 15 assertions** on loopback. It covered guest rejection, login/logout with cookies, a missing CSRF header, an authenticated Provider profile write, booking-value settlement status, and role isolation in both directions through Provider and Admin routes.
- From the backend directory in a fresh PowerShell session, load the private test profile with . ./storage/app/private/provider-mysql/use-test-env.ps1. Verify the effective engine, loopback host, port 33319, schema marketplace_app_provider_test, server UUID, account and schema-scoped grants before writing. Concurrency workers use distinct connections to the same approved instance. Run php vendor/bin/phpunit --do-not-cache-result after verification. Use mock AI and fake mail, clean up only owned fixtures, then close the test shell before switching to development.

## Deployment and release gates

| Prerequisite | Evidence required before cutover |
| --- | --- |
| Runtime and schema | Confirm PHP extensions including GD, fileinfo and PDO MySQL, and the expected PHP/Laravel dependencies. Verify target migration status and compatibility of existing profiles and bookings. Any migration operation requires separate approval. Confirm backup and restore, then record the rollback owner and procedure. |
| First-party authentication | Check trusted HTTPS API and SPA origins, stateful domains, CORS and cookie scope, shared rate-limit storage, and database sessions on the account connection. Verify trusted role-specific reset destinations and the canonical Provider verification origin. Protect app keys, signed links, tokens and sensitive headers. |
| Queue and mail | Verify the database queue runs on the account connection and has supervised workers and failure monitoring. Use a non-logging mail transport. In authorized staging, check signed verification and reset links end to end, expiry, retry and sanitized failure behavior, plus reset request timing at ingress. |
| Private storage and schedule | Verify durable private evidence, portfolio, catalog and booking-file storage shared by the relevant app processes. Check access controls and upload limits. Run the scheduler and monitor evidence and portfolio reconciliation. Confirm backup, retention and recovery for the database and private files. |
| AI if enabled | Confirm authorized model, secrets, egress and privacy/retention acceptance. Verify eligible trial rows, quota and upstream failure behavior. Live or paid calls require separate approval. |
| Go/no-go | Keep release blocked until Admin confirmed cancellation and verified payment evidence have separately approved implementations or contracts and verification evidence. Record scope approval, test results and staging sign-off. Monitor application errors, queue failures and private-storage failures after deployment. |

Deployment and live staging prerequisites remain open. The [release gates](../FUTURE_WORK.md#release-gates) record ownership and closure criteria.

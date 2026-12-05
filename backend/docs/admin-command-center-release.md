# Admin Command Center Backend Release

## Readiness

- **Backend scope:** Dashboard, registries, saved preferences, Batch Analytics, operational queues, search, previews, durable activity, audit, deterministic intelligence, and on-demand Hybrid Insights. Administrative management endpoints retain their existing contracts.
- **Deployment:** Oracle MySQL 8.0.46 is the verified reference. The existing local development database uses MariaDB 10.4.32 on port 3306 and still needs the approved transition and migration procedure below.
- **Product:** Frontend wiring and browser integration tests remain outstanding. Hybrid AI was verified using controlled fakes. A live provider smoke test needs separate authorization before live activation.

## Authentication and access

Use the existing Fortify web session and Sanctum. In the SPA, send cookies and the CSRF header for mutations.

1. Call `GET /sanctum/csrf-cookie`, then `POST /login` with credentials.
2. If `two_factor` is `true`, show the challenge and send `POST /two-factor-challenge` with either `code` or `recovery_code`. A successful challenge returns `204`. Gate protected screens on `GET /api/admin/me` after authentication. Pending challenges cannot read protected APIs.
3. For enrollment, use Fortify password confirmation, `POST /user/two-factor-authentication`, and `POST /user/confirmed-two-factor-authentication`. QR and recovery-code routes are dedicated Fortify setup routes and require the authenticated user's password confirmation. Keep setup material out of logs, telemetry, and general profile caches.
4. `POST /logout` ends the session. On `401` clear frontend session state. On `403` show access denied. Normal login returns `two_factor: false`. Invalid challenges return `422`, and the two-factor limiter returns `429` when the limit is reached.

Admin routes require an authenticated, active account with role `admin`. Generic account and administrative responses omit the MFA secret, recovery codes, password hash, and remember token. **Passkeys are disabled.** Reactivation requires separate verification of the user-model contract, WebAuthn relying-party configuration, enrollment, login, and active-account enforcement.

## Dashboard, registry, and metrics

All paths below are relative to `/api/admin`.

| API | Contract |
|---|---|
| `GET /me`, `GET /dashboard` | Minimal current admin identity, and the legacy dashboard counts and recent bookings. |
| `GET /dashboard/registry` | `kpis`, `charts`, and `quick_actions`. Use definitions, scope, chart compatibility, data sources, and navigation metadata from this response. |
| `GET /dashboard/preferences` | `preferences`, `revision`, `schema_version`, `defaults`, `limits`, and `options` for the authenticated admin. |
| `PUT /dashboard/preferences` | Send current integer `revision` and all three ordered arrays, with optional featured KPI. To reset, send `revision` and `reset_to_default: true` alone. Stale updates return `409` with the current server layout and revision. Unknown and duplicate identifiers produce `422`. |
| `GET /analytics/batch` | Read selected KPI and chart data using `kpi_ids[]`, `chart_ids[]`, and optional `explorer_chart_id`. At least one selection is required. Returns `as_of`, `period`, and `kpis` and `charts` maps keyed by registry ID. The same chart can serve a widget and the Explorer with one returned result. Send `include_kpi_trends=1` to include daily trends for the selected eligible KPIs without using chart-widget slots. |
| `GET /analytics` | Legacy report, with optional `include=new_bookings_comparison` or `include=booking_performance`. Use supplied drill-down filters. |
| `GET /analytics/marketplace` | Marketplace period data, growth series, and current listing/provider snapshots. |
| `GET /ai/operations` | Recorded sessions and subscription-period activity. `include=ai_performance` returns supported adoption data. Existing nullable token fields do not constitute verified token analytics. |

**Batch date rules.** Send `date_from` and `date_to` together as `YYYY-MM-DD`. The default is 30 calendar days, maximum 90, with no future end date. The approved frontend presets Today, Last 7 days, Last 30 days, and Custom use the same parameters. `compare=0` skips previous-period work. Report dates use Asia/Amman and boundaries use UTC. A report ending today can be partial. Snapshots use current state, with no historical comparison. `as_of` fixes time boundaries, without providing a transactionally consistent snapshot across queries.

**Preferences.** `kpi_ids` allow 1–8, `chart_widget_ids` allow 0–4, and `quick_action_ids` allow 0–4. Defaults in saved display order:

- KPIs: `new_bookings`, `pending_providers`, `bookings_total`, `spaces_total`, `services_total`, `ai_sessions`.
- Charts: `new_bookings_trend`, `ai_sessions_by_tool`. The Explorer selection is independent of the additional widgets.
- Quick Actions: `manage_users`, `provider_approval_queue`, `manage_providers`, `browse_spaces`. They are navigation shortcuts. The approval queue uses `count_metric_id: pending_providers` from Batch and stays accessible at zero.

**Featured KPI.** Preferences and defaults expose nullable `featured_kpi_id`. Select one eligible KPI from the submitted `kpi_ids`, within the existing eight-KPI limit. An explicit `null` clears it. Older clients that omit the field preserve the stored choice only while it is eligible and still selected. Explicit invalid or unselected IDs produce `422`. Resets clear the field and stale revisions return it with the winning layout. Defaults and migrated layouts start at `null`. The additive contract keeps `schema_version: 1`.

### Registered identifiers

| Area | KPI IDs |
|---|---|
| Bookings and operations | `new_bookings`, `bookings_total`, `pending_bookings`, `upcoming_pending_bookings`, `past_start_pending_bookings`, `pending_providers` |
| Marketplace | `spaces_total`, `services_total`, `new_customer_accounts`, `booking_customers`, `returning_customers`, `new_provider_profiles`, `approved_active_providers`, `providers_receiving_bookings`, `providers_without_published_listings`, `eligible_published_spaces`, `eligible_published_services`, `eligible_published_packages` |
| AI | `ai_sessions`, `unique_ai_users`, `average_ai_sessions_per_user`, `new_ai_users`, `returning_ai_users`, `new_ai_subscriptions` |

Chart IDs: `new_bookings_trend`, `ai_sessions_by_tool`, `booking_status_distribution`, `customer_growth_trend`, `provider_growth_trend`, `marketplace_supply_distribution`, `marketplace_participation`, `ai_sessions_trend`, `ai_user_adoption_trend`, `booking_creation_heatmap`. Registry consumers accept both `metric_id` and `metric_ids`. Each Batch chart returns compatible types and series, with current points and optional previous points. Points include `key`, `value`, and nullable `drill_down`.

**KPI trends.** Registry KPIs expose nullable `trend_chart_id` and separate boolean `featured_eligible`. The five eligible metrics are new bookings, new customer accounts, new provider profiles, recorded AI sessions, and first-recorded AI users. For opted-in requests, find the series by its chart ID in `charts` first, then `kpi_trends`. The latter contains only trend charts absent from the widget and Explorer results. Requests without the opt-in keep their previous response shape.

**Booking creation heatmap.** This chart counts bookings by the weekday and hour when the record was created in Asia/Amman. The current series and its optional equivalent prior series each return 168 cells. Weekdays are ISO 1–7 (Monday–Sunday) and hours are 0–23. A cell has `value: null` when `observed_seconds` is zero. Observed hours with no bookings have `value: 0`. Partial hours report their actual covered seconds, and repeated local hours accumulate both occurrences. For each period the cell counts sum to its `new_bookings` KPI, and share its UTC cutoffs. The grouping uses creation timestamps irrespective of scheduled start. Cells have no drill-down. It uses the existing widget limit of four.

### Availability and drill-downs

- `available` includes a valid zero. `not_applicable` covers undefined calculations such as an average with no denominator. `unavailable` covers unsupported or absent data and `error` is a failed calculation. Preserve `null` values and individual chart-series states. A zero previous baseline leaves percentage change null.
- Follow `drill_down.path` and its exact `filters`. Bookings use `created_from`/ `created_before` for creation periods and `pending_scope`/ `pending_as_of` for pending snapshots. Marketplace lists use `marketplace_metric` with applicable `period_from`/ `period_before` or `eligibility=eligible_published` for eligible catalog entries. Preserve case, boundary inclusivity, and UTC values. A null drill-down has no matching record link.
- Browser destinations and API paths are distinct. For example, `/spaces/{id}` opens the UI and `/api/admin/catalog/spaces/{id}` loads details. Optional preview results and search IDs are strings.

## Operational APIs

| API | Parameters and response |
|---|---|
| `GET /work-queue` | Legacy `type`, `counts`, `items` remains available. With `view=smart`, use `type=pending_providers\|upcoming_pending_bookings\|past_start_pending_bookings`, `search`, `sort=default\|oldest\|newest`, `per_page=1–50`, `page`, and optional UTC `as_of`. Use `counts.by_type` and `counts.by_priority` for unfiltered totals and `items.total` for the filtered list. Follow page URLs to preserve the server-resolved `as_of`. |
| `GET /search` | Send `q` up to 100 characters, at least two unless it is a positive single-digit ID, optional `types[]` and `limit=1–5`, default 4. `groups` contains `items` and `has_more`. Payments are an explicit opt-in and search by local ID or local reference. Global Search excludes email and internal payment identifiers. |
| `GET /users/{id}`, `/providers/{id}`, `/bookings/{id}`, `/catalog/{type}/{id}`, `/payments/{id}` | Add `?view=preview` for a limited `data` payload with status and relevant `related` links. Full detail remains available through the original call. Catalog types are `spaces`, `services`, and `packages`. |
| `GET /activity`, `GET /audit-log` | Fetch `data`, `coverage`, `from`, `before`, and cursor links. Filter by `type`, `category`, paired `subject_type`/ `subject_id`, exact event ID via `search`, UTC `from`/ `before`, `sort`, and `per_page=1–50`. Audit additionally accepts `actor_id` and returns it per row. Defaults cover the last 30 days with maximum 90 days. Follow returned URLs. |
| `GET /ai/insights` | Returns `report` with `as_of`, period, deterministic evidence, findings, limitations, and coverage state. It makes no AI calls. |
| `POST /ai/insights` | Legacy body may include dates and retains `status`, `report`, and `insights`. Send `mode: "hybrid"` for on-demand advisory interpretation. Render the `report` even for `no_data`, `busy`, `cooldown`, `unavailable`, or `invalid_response`. Mark `insights.origin: ai` as interpretation and render text as plain content. The existing POST rate limit is five requests per minute. |

Catalog lists and image reads stay under `/catalog/{type}`. Resource lists for users, providers, categories, reviews, bookings, and payments retain their existing filters and detail contracts. Management actions use `PATCH /users/{id}/status`, `PATCH /providers/{id}/approval`, `PATCH /catalog/{type}/{id}/status`, `PATCH /reviews/{id}/status`, and `POST/PATCH/DELETE /categories` on the existing collection or record route. Use current action validation and show conflict messages before refreshing. Publishing requires an approved profile, active non-deleted provider account, and active category. Hiding remains allowed under its current transition rules. Booking decisions remain with providers.

Activity captures registration, suspension/reactivation, provider review, catalog publish/hide, category creation/status/deletion, and review moderation. Audit is the administrative subset. Capture starts with the deployed write paths, with historical coverage unavailable. Empty pages mean no captured events for the filters. A deleted subject retains its ID and has `destination: null`. The append-only rule is application-level. Structured audit contains actors and transitions, while existing decision reasons remain in their existing write paths and logs. Notifications and Work Queue retain their separate responsibilities.

## Frontend release work

- In `OverviewPage`, integrate Registry, preferences, and one selected Batch request. Preserve preference order, show stale-revision conflicts, and keep chart failures local. Poll the active overview at the agreed 60-second cadence and limit polling to read endpoints. In `InsightsPage`, expose Hybrid generation as a user action.
- Wire the challenge into the sign-in flow before establishing the Admin session. Update `WorkQueuePage` type filters, priority indicators, search, previews, and user-visible error states. Switch the header `GlobalSearch` to the grouped endpoint and map result URLs to `ResourceDetail`. Pass server-provided drill-down filters through `ResourceList`. Add Activity and Audit routes and cursor-based navigation.
- Add browser integration tests for normal and MFA login, challenge errors and logout, saved preferences and stale revisions, KPI and chart drill-down totals, anchored Work Queue pagination, search and preview navigation, Activity/Audit cursor behavior, and deterministic and Hybrid fallback states. No frontend files were changed in this release batch.

## Schema and development transition

- Add `admin_dashboard_preferences` to the ERD. `user_id` is both PK and FK to `users.id`, with delete cascade. The row contains three ordered JSON arrays, `schema_version`, and `revision`.
- Add `marketplace_activity_events` with bigint event, actor and subject identifiers, type fields, UTC `occurred_at DATETIME(6)`, bounded JSON metadata, and a nullable unique `creation_key`. Actor and subject are logical references that remain after deletion. Index order is `(occurred_at,id)`, `(event_type,occurred_at,id)`, `(subject_type,subject_id,occurred_at,id)`, and `(actor_id,occurred_at,id)`.

The current local MariaDB development database has these five pending migrations, in order:

| Migration | Dependency and result |
|---|---|
| `2026_11_27_185535_add_two_factor_columns_to_users_table` | Existing `users` schema. Adds Fortify MFA columns. |
| `2026_11_27_185536_create_passkeys_table` | Existing `users.id` and configured passkey user model. Creates the historical schema for migration parity. It does not enable Passkeys. |
| `2026_11_27_195104_create_personal_access_tokens_table` | Existing Sanctum installation and compatible polymorphic identity columns. Creates token storage. |
| `2026_12_02_100000_create_admin_dashboard_preferences_table` | Existing `users.id` with compatible bigint key type. Creates one preference row per admin. |
| `2026_12_02_160000_create_marketplace_activity_events_table` | Standalone creation with logical actor and subject references. Enabled write paths depend on this table being present. |

**Procedure requiring separate authorization.** Confirm the intended Oracle development schema, server version, host, port, application environment, and database identity. Take and verify a restorable backup of MariaDB. Rehearse migration on a disposable Oracle development copy with verified data transfer and migration history. Check JSON columns and comparable row counts and constraints across engines. Run `php artisan migrate:status` and inspect `migrate --pretend` for the exact approved pending paths on that copy. Review the SQL and apply only approved migrations in the verified target, in order, before switching the application connection. Verify foreign keys, indexes, migration status, authentication, preferences, and activity capture. Retain the source backup and old connection details for rollback. Account for writes during cutover. The isolated test database is distinct from the development target.

**Deployment configuration.** Require `APP_DEBUG=false`, the correct HTTPS `APP_URL`, secure session cookies, and a reviewed Sanctum stateful-domain and CORS allowlist. Verify the database-backed Laravel cache and locks, session persistence across workers, and clock agreement for TOTP. Keep keys in environment secret management. The OpenAI key is optional for deterministic reporting. Verify the configured model and use an explicitly authorized bounded live smoke test before activating live Hybrid generation. UTC is the intended storage convention for event/report boundaries. Historical demo timestamps have not been audited.

## Known limits and deferred domains

- **O1 follow-up:** Provider concurrency regression is pending verification of the isolated Provider test runner. PHP CLI GD is unavailable in the verified Admin test environment.
- **Heatmap scalability:** MySQL 8.0.46 scanned all 25,001 synthetic bookings for each 1-, 30-, and 90-day sample before UTC filtering and temporary-table aggregation. SQL p95 was 6.24, 9.26, and 12.81 ms respectively. One query supplied the heatmap, selected KPI and daily trend per sample with comparison off. No new index is authorized.

- **Smart Queue page cap:** With more than 10,000 pages, requesting `view=smart&page=10000` can return an `items.next_page_url` for page 10001, which validation rejects. A future compatible correction can cap navigable links and keep `items.total` accurate, or introduce a cursor contract with explicit consumer approval.
- **Bookings:** lifecycle events, completion/cancellation rates, response times, cohorts, and demand heatmaps need verified transition timestamps, history coverage, denominators, and an approved definition of demand. Availability and capacity need authoritative inventory and scheduling write paths.
- **Marketplace:** retention cohorts, attribution, geography, and provider performance need reliable history, attribution rules for packages and tied categories, usable location data, and agreed measures. Eligible published counts cannot establish capacity or a supply shortage.
- **AI:** lifecycle, failures, latency, tokens, cost, and admin usage need per-attempt instrumentation and provider usage reconciliation. Entitlement and trial conversion require durable subscription lifecycle and billing events. Recorded session and subscription-period metrics retain their current definitions.
- **Finance:** booking value and averages need agreed populations, currency, and time bases. Collection and refunds need reconciled payment/settlement events. Commission, payables, subscription revenue, MRR, costs, and profitability require authoritative ledgers and business rules. Historical activity backfill is a separate decision.

## Performance baseline

Measured over local HTTP on Oracle MySQL 8.0.46, with 2,000 synthetic accounts, 201 profiles, 1,002 listings, 25,001 bookings, 75,000 AI sessions, 1,000 subscription periods, and 20,000 activity events spread deterministically over a year. The reporting range was 2026-11-02 through 2026-12-01, with a fixed snapshot time of 2026-12-02 10:00 UTC. Each scenario had two warmups and 15 measured requests. SQL includes the session user lookup. Bytes are the uncompressed JSON body. This is the baseline for future equivalent experiments.

| Scenario | HTTP p50 (ms) | HTTP p95 (ms) | SQL | JSON bytes |
|---|---:|---:|---:|---:|
| Returning AI Users | 321.09 | 375.11 | 2 | 281 |
| AI session daily trend | 165.98 | 210.23 | 2 | 1,912 |
| Booking creation KPI + trend | 160.74 | 177.11 | 2 | 5,304 |
| Pending booking snapshots | 149.85 | 176.85 | 2 | 757 |
| Customer/returning customer/provider participation | 215.20 | 251.21 | 4 | 954 |
| Global Search, default groups | 162.46 | 185.93 | 8 | 2,531 |
| Activity, filtered by type | 147.98 | 182.08 | 3 | 5,746 |
| Activity, next cursor page | 141.94 | 162.01 | 3 | 6,009 |
| Audit, filtered by actor | 154.94 | 171.65 | 4 | 5,981 |
| Deterministic Insights | 345.93 | 404.78 | 20 | 8,189 |

### Candidates requiring separate approval

| Candidate | Query and measured plan | Expected benefit and trade-off |
|---|---|---|
| `ai_sessions(created_at)` | Daily session aggregation filters `created_at >= ? AND created_at < ?` before day bucketing. It scanned 75,000 rows, with a temporary grouping step at about 100 ms. | Range access for short periods and the active-users subquery described below. Adds an index entry per session and maintenance on creation or timestamp changes. |
| `ai_sessions(user_id, created_at)` | Returning-user classification gets period-active users and groups retained history by user using `MIN(created_at)`. MySQL scanned the session table twice and materialized results, with about 328 ms inside MySQL. | Test date-first access for active users and user-first coverage for retained-history lookup. Measure this independently and together with the date-only index. Neither replaces the existing unique relationship keys. Additional disk and insert cost applies. |
| `bookings(created_at)` | New-booking ranges filter `created_at >= ? AND created_at < ?`; daily aggregation scanned 25,001 rows in about 7.6 ms. | Possible range access for narrow creation windows and drill-downs. Adds disk and insert cost. Lower immediate priority than AI. |
| `bookings(status, starts_at)` | Pending KPI uses `WHERE status = ?` and conditional sums on `starts_at`. It scanned the table in about 7.0 ms. Queue record queries also apply a start-time range in `WHERE`. | Can cover the pending aggregation and support queue range access. Conditional sums alone do not restrict the index range by start time. Status transitions would update this secondary index. |
| `bookings(customer_id, created_at)` | Customer and Returning Customer participation use correlated booking existence with current and historical creation ranges. Existing FK index was used with date filtering. Returning Customers took about 98 ms. | May cover date predicates and reduce per-customer rows read. Evaluate overlap with the existing FK-supporting index before any removal. |
| `bookings(provider_profile_id, created_at)` | Provider participation uses correlated existence on provider and creation range. Existing FK index was used, taking about 6.2 ms. | Same potential access improvement for providers, with lower measured urgency and the same storage/write-cost trade-off. |

The code paths for these experiments are `app/Services/Admin/AiPerformanceQuery.php`, `AnalyticsReport.php`, `BookingPerformanceQuery.php` and `MarketplacePerformanceQuery.php` under the same service directory. Any chosen schema change affects the `ai_sessions` or `bookings` table and requires an approved migration decision under the clean migration strategy. The creation migrations are `2026_11_27_190019_create_ai_sessions_table.php` and `2026_11_27_190011_create_bookings_table.php`. This batch adds no indexes.

Global Search partial text used full scans and sorting across the selected record groups. Match semantics would change with prefix-only or full-text search. Retain the current contract pending measured need and a separate decision. Activity used the existing time/type indexes with backward ranges, and the tested filtered page reached its 21-row limit in about 0.06 ms inside MySQL. The audit actor was intentionally concentrated in the fixture, and MySQL chose the time index. Recheck selective actors on representative data before proposing activity index changes. Deterministic Insights ran 19 analytics queries plus authentication and shares existing metric definitions.

## Release verification checklist

- [x] Targeted authentication, MFA, publication eligibility, and integrated API contract tests on Oracle MySQL 8.0.46.
- [x] Two consecutive complete PHPUnit runs, each with 90 tests and 1,822 assertions, the same 38-table baseline, 33 recorded migrations, and zero application fixture rows afterward.
- [x] Newman verified 71 requests and 115 assertions, including a real Fortify recovery challenge, denied pre-challenge access, private fields, and the integrated Admin API. AI was mocked. The catalog image check covered missing or unavailable data, with live media serving left to deployment smoke tests.
- [x] Recorded representative HTTP and MySQL execution-plan baselines. Removed benchmark and Newman data and verified all 38 tables against the original baseline.
- [x] PHP lint, Pint, and `git diff --check`.
- [ ] Approve and execute Oracle development transition and verify deployment configuration.
- [ ] Complete frontend implementation and browser acceptance.
- [ ] Obtain separate approval for any live AI smoke test.

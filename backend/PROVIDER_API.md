# Capture Provider REST API Plan

The baseline `61e5189` has shared authentication and Admin endpoints. It has no implemented `/api/provider` routes. **Implemented** below identifies verified existing contracts. Every Provider route and request/response shape in the proposed sections is **Planned** and **Requires Approval** before implementation. Fields described in prose are semantic inputs, with exact keys, enums, bounds and payload fields subject to contract approval unless an approved requirement already fixes them. **Deferred** operations have no route in this plan. See the [requirements](PROVIDER_REQUIREMENTS.md), [architecture](PROVIDER_ARCHITECTURE.md) and [release gates](../FUTURE_WORK.md#release-gates).

## Shared conventions

- **Access states.** Guest means a caller without an authenticated session. Active account means signed in and eligible under shared account guards. Onboarding means an active Provider with access to their own application. Pending and rejected Providers may use onboarding only as allowed by transition rules. Verification initiation can be accessed before verified email. The proposed gates for the remaining onboarding operations must be approved, and submission requires verified email. Approved means an active, email-verified, Admin-approved Provider. Approved operations target only the caller's Provider profile and owned records. Admin operations stay behind existing Admin authorization. A Provider never supplies the effective owner, role, approval, publication or online payment state.
- **Transport and errors.** Use existing first-party Sanctum session cookies and CSRF protection for the SPA. Shared authentication keeps its existing Fortify responses. In proposed routes, the common errors are `401` for missing authenticated session, `403` for wrong role or ineligible account/approval, `404` for missing or out-of-scope records, `419` where session CSRF applies, `422` with `message` and field `errors` for validation, and `409` for conflicting state or capacity. Use `429` only on operations with a verified limiter. Uploads can also be rejected at configured request size limits. Report generic server errors without exception detail. Expected route-specific conflicts appear below.
- **Success responses.** The suggested Provider convention uses `200 {"data": ...}` for a single resource or summary, `201 {"data": ...}` for creation, `204` for a removal without a body, and bounded JSON pagination for lists. The baseline uses Laravel paginator JSON on Admin lists and `data` envelopes on Admin details, with exceptions such as Admin identity and Fortify. Preserve existing response formats. Formal approval must settle Provider list metadata, field allowlists, nested resources, download headers and export formats.
- **Static and parameterized routes.** For approved route shapes, register static collection paths such as an export before competing resource-ID routes or constrain the resource parameter to its approved identifier format. Use a numeric constraint only where those IDs are verified as numeric. Test that the static path reaches its operation and that invalid identifiers cannot claim it. This rule does not approve any proposed path.
- **Lists and exports.** Where a row says paginated, the proposed common query is `page`, bounded `per_page` and an allowlisted `sort` with a stable ID tie-breaker. Optional search and filters are operation-specific below. Validate types and ranges in the database query boundary. Exports use the equivalent authorized filters and a bounded row or time range. Identify timezone for dates and use JOD for currency. Avoid exposing private storage paths, direct contact details, verification evidence metadata beyond what each operation needs, and unrelated personal data.

## Shared authentication

**Implemented endpoints outside the Provider prefix.** Use JSON negotiation on API calls. Session routes retain their installed Fortify validation and failure behavior.

| Method and path | Caller, inputs and validation | Response and effects |
| --- | --- | --- |
| `GET /sanctum/csrf-cookie` | First-party SPA, no body | `204` with session/CSRF cookies as applicable. Use before session writes. |
| `POST /login` and `POST /logout` | Login is for guests with email, password and optional remember flag. Logout requires a session and has no body. | Login `200` with `two_factor` flag and `422` for failed credentials or `429` when throttled. Logout `204` and invalidates the session. |
| `POST /register` | Guest supplies name, unique email and confirmed password. | `201`, shared registration. This route does not assign a client-selected Provider role or create a Provider application. |
| `GET /api/user` | Authenticated through Sanctum, active account, no body. | `200` with the existing serialized user response. `401` or `403` as applicable. |
| `POST /forgot-password` | Guest, valid email. | `200` generic message for sent, unknown and broker-throttled outcomes. `422` for malformed email. Live link delivery and request-level hardening remain open. |
| `POST /reset-password` | Guest supplies token, email and confirmed new password. | `200` with a message on success, `422` for validation or broker failure. Success leaves the caller signed out. |
| `PUT /user/password` and `POST /user/confirm-password` | Authenticated, valid current password. Updating also requires a confirmed new password. | `200` for update and `201` for confirmation. `422` on invalid input or current password. |
| `GET /user/confirmed-password-status` | Authenticated, no body. | `200` with the current password-confirmation status. |
| `POST /two-factor-challenge` | Caller in pending MFA login session supplies a valid TOTP or recovery code. | `204` on success, `422` on failed validation and `429` when throttled. Recovery codes are single-use during login. |
| `POST /user/two-factor-authentication`, `POST /user/confirmed-two-factor-authentication`, `DELETE /user/two-factor-authentication` | Authenticated with recent password confirmation as required. Confirm takes the TOTP. | `200` on enable, enrollment confirmation and disable. Invalid confirmation or session state follows Fortify's existing errors. |
| `GET /user/two-factor-qr-code`, `GET /user/two-factor-secret-key`, `GET /user/recovery-codes`, `POST /user/recovery-codes` | Authenticated owner of the configured MFA data, subject to password confirmation. No request body. | Existing setup responses return the QR SVG and URL, the setup key, or the recovery-code array. The key endpoint returns `404` when MFA is disabled. Recovery-code rotation returns `200`. Keep sensitive setup responses out of logs and Provider resource payloads. |

**Proposed authentication operations.** `POST /api/provider/register` creates an account and initializes Provider onboarding for a guest. Validate unique email, password confirmation, required identity inputs and an individual/business type. The server assigns the role. Proposed `201` returns minimal onboarding status, with `422` for invalid input. The registration-to-session behavior is open.

| Proposed method and path | Caller, input and validation | Response and effects |
| --- | --- | --- |
| `GET /email/verify/{id}/{hash}` | Candidate shared Fortify route, disabled at baseline. Signed link for the current active Provider account. Validate signature, expiry and account match. | Candidate `204` for verified JSON callers, with an SPA redirect contract pending approval. Reject unauthorized or invalid links. |
| `POST /email/verification-notification` | Candidate shared Fortify route, disabled at baseline. Active unverified account, no body, with approved throttling. | Candidate `202` for accepted resend. Final delivery, retry and error behavior require approval. |
| `GET /api/provider/sessions` and `DELETE /api/provider/sessions/{session}` | Conditional on session storage and safe public session references. Active signed-in owner only. List has no body; revocation validates the owned session reference and any recent-password requirement. | Candidate `200` with minimal own-session metadata and `204` for revocation. Approve current-session behavior and retention. No raw session identifiers or tokens in resource output. |


## Onboarding and verification

| Proposed method and path | Caller, input and validation | Response, side effects and specific errors |
| --- | --- | --- |
| `GET /api/provider/onboarding` | Active Provider on their own application. No body. | `200` with application status, completion indicators, allowed next actions and caller-visible reason where authorized. No raw evidence paths. |
| `PATCH /api/provider/onboarding` | Own editable application. Allowlisted identity/type values and validated per-type fields. | `200` with draft onboarding state. `409` if pending evidence is frozen or the legal identity/type is locked after approval. |
| `POST /api/provider/onboarding/documents` and `DELETE /api/provider/onboarding/documents/{document}` | Own editable application. Upload a fixed allowed document type and private file, or select a file on that application. Validate requirement matrix, file content/size and lifecycle. | `201` or `204`. Pending evidence is frozen. `409` on a frozen or otherwise ineligible application. Exact evidence persistence, document limits and cleanup require approval. |
| `POST /api/provider/onboarding/submit` | Active, email-verified owner with complete required evidence. Initial submission or correction after rejection, subject to approved transition rules. | `200` with pending state; freeze evidence atomically. `409` if transition is unavailable, `422` if the submission is incomplete. |

**Admin compatibility.** `PATCH /api/admin/providers/{provider}/approval` is **Implemented** for authorized Admins. It requires `status` set to `approved` or `rejected` and a string `reason` up to 1,000 characters. It checks pending-account eligibility and returns `200` with `data.id` and `data.approval_status`. Conflicting state returns `409`, and invalid fields return `422`. See the [verified audit boundary](PROVIDER_ARCHITECTURE.md#security-data-integrity-and-reuse). Private evidence download is a **Planned** Admin-only GET operation with path and retention contract pending separate approval and `403`/`404` for unauthorized or out-of-scope evidence. The atomic reason requirement remains separate from the existing approval route.

## Provider profile

| Proposed method and path | Caller, input and validation | Response and effects |
| --- | --- | --- |
| `GET /api/provider/profile` and `PATCH /api/provider/profile` | Approved, own profile. GET has no body. PATCH accepts public business fields only, with length, URL and privacy validation. | `200` for profile or updated profile. Includes completion and derived categories where available. Public edits apply directly for MVP. Legal identity/type and public contact details are outside these writable fields. |
| `GET /api/provider/profile/portfolio` and `POST /api/provider/profile/portfolio` | Approved, own portfolio. GET paginated with optional media type. POST accepts supported media reference, title and metadata. Validate any related catalog record belongs to caller. | `200` list or `201` entry. Support approved image handling and external video links where compatible. Direct video upload is excluded. |
| `PATCH /api/provider/profile/portfolio/{item}` and `DELETE /api/provider/profile/portfolio/{item}` | Approved, owned item. PATCH validates the same writable media and metadata contract. DELETE has no body. | `200` or `204`. Attachment retention and URL rules need contract approval. |

## Spaces, services, equipment and packages

**Implemented in M2.** All routes in this section and the next two require an active, email-verified, Admin-approved Provider. IDs must be numeric and in the caller's scope. JSON lists use Laravel resource pagination with data, links and meta. Catalog collections accept search (title and slug where available), status, category_id, page, per_page (default 15, maximum 50), and sort (created_at, updated_at, title, or a minus prefix for descending). The default is descending created_at with an ID tie-breaker.

| Resource under /api/provider | Methods | Inputs and effects |
| --- | --- | --- |
| /spaces | GET and POST on the collection. GET, PATCH and DELETE on /{id}. | Required title, category_id, address, city and capacity. Supply a positive hourly_rate, daily_rate or both. |
| /services | Same CRUD methods. | Required title, category_id, service_kind, price, pricing_unit (fixed/hourly) and location_mode (remote/onsite/customer_location). Only onsite may link an owned space_id. |
| /equipment | Same CRUD methods. | Required title, category_id, stock_quantity and addon_price. Optional out_of_service_quantity and Provider-unique inventory_code. Inventory has no independent publishing or booking. |
| /packages | Same CRUD methods. | Required title, category_id, deliverables and price. POST also takes items, with at least one included item. PATCH updates package fields. |
| /spaces/{id}/equipment, /services/{id}/equipment, /packages/{id}/items | PUT | Replaces up to 50 items atomically and returns the ordered composition. |

Each composition item takes id (the resource ID), quantity and is_optional. Package items take type (spaces, services or equipment) and may set duration_minutes. Spaces and Services reserve one exclusive resource per line. Equipment quantities are bounded by usable stock. Optional items can provide addon_price and addon_pricing_unit (per_booking/per_hour) together. Included items carry no separate charge. Optional notes and sort_order are supported. Prices use JOD with up to three decimal places.

New records start in draft. Admin alone publishes a bookable listing. Full readiness applies to new and Provider-edited records and requires valid resources, an active category and 1–10 listing images, including 1–10 images for each attached Equipment record. A Provider mutation demotes the published listing and affected published dependents atomically. Untouched legacy records retain legacy Admin publication rules. Deletion archives the row, preserving historical references, and returns 409 while live catalog dependents or future confirmed reservations require it.

## Catalog images

**Implemented in M2.** GET /api/provider/catalog/{type}/{item}/images lists image metadata and preview URLs. POST uploads a single file and returns 201. On /{image}, GET streams authorized bytes, PATCH updates or replaces, and DELETE removes with 204. Use POST with _method=PATCH for multipart replacement. Uploads accept decoded JPEG, PNG or WebP up to 5 MiB. Optional metadata includes sort_order, is_cover, alt_text and caption. Drafts may have no images. The tenth image is the cap, and removing the last image from a published listing returns it to draft. Responses omit storage keys.

## Availability and scheduling

| Method and path | Inputs and effects |
| --- | --- |
| GET /api/provider/availability | Paginated active rules. Optional resource_type and resource_id, kind, and an inclusive from/until date pair (up to 31 days). |
| POST /api/provider/availability | Creates a Provider default rule or an owned Space, Service or Package rule when resource_type and resource_id are supplied. |
| PATCH or DELETE /api/provider/availability/{rule} | Updates a rule in its existing scope or deactivates it. Returns 409 if the change would reduce hours used by a confirmed reservation. |
| GET /api/provider/availability/slots | Requires resource_type, resource_id, unit and inclusive from/until dates (YYYY-MM-DD, up to 31 days). Hourly requests require duration_minutes in 30-minute increments. Fixed requests use the configured duration rounded up to the grid, or require duration_minutes if none is configured. Daily requests omit duration_minutes and return the working intervals for each available day. |

Weekly hours use ISO weekdays (1 is Monday), Asia/Amman start_time/end_time (HH:mm), and optional inclusive effective_from/effective_until dates. Dated extra_open and blocked rules require offset-bearing starts_at and ends_at timestamps, stored in UTC. Resource weekly hours replace Provider weekly hours when applicable. Extra openings are combined across both scopes, and blocks are subtracted last. Slots return offset-bearing timestamps and the business timezone. Intervals are half-open. Daily Space bookings use all effective working intervals on the local date.

Package slots evaluate included resources at a shared start, with per-component durations and concurrent Equipment stock. Timed remote Services have capacity one per Service. Confirmed booking snapshots consume capacity. Pending requests and slot reads do not reserve inventory. The booking acceptance milestone must recheck full capacity, including optional selections, under the Provider scheduling lock.

## Bookings

| Proposed method and path | Caller, input and validation | Response and rules |
| --- | --- | --- |
| `GET /api/provider/bookings` and `GET /api/provider/bookings/{booking}` | Approved, owned bookings. List paginates and accepts search, validated status/date filters and allowlisted sorts. Detail has no body. | `200` paginated list or detail with preserved booking price and item snapshots. |
| `POST /api/provider/bookings/{booking}/accept` and `POST /api/provider/bookings/{booking}/reject` | Approved, owned pending booking. Approval needed for optional or required reason fields and exact bounds. | `200` updated booking. `409` for changed state or conflicting capacity. Acceptance rechecks eligibility and every package component under locks and commits atomically. Rejection does not reserve capacity. |
| `PATCH /api/provider/bookings/{booking}/internal-notes` | Approved, owned booking. Validate length/content and note visibility. | `200` with Provider-only note projection if exact column scope is approved. No customer or public exposure. |
| `GET /api/provider/bookings/export` | Approved, owned bookings; validated list filters, bounded dates and CSV or Excel format as supported. | `200` download. Unsupported format `422`. Exact fields and Excel dependency compatibility require approval. |

Customer completion is outside the Provider write API. Confirmed cancellation remains Admin-only and is a release blocker pending separate approval. Formal rescheduling is deferred.

## Booking messages

**Planned.** `GET /api/provider/bookings/{booking}/messages` returns a `200` paginated thread. `POST /api/provider/bookings/{booking}/messages` validates message content or one supported attachment and returns `201`. Client-supplied message IDs and same-booking reply references remain conditional on verified schema compatibility and explicit contract approval. The existing schema has a required stored client message ID scoped uniquely to booking and sender, plus an optional same-booking reply reference. Approve how the stored ID is populated and how retries are handled before accepting either field in the API. `PATCH /api/provider/bookings/{booking}/messages/{message}/read` records read state where the existing single-message representation is compatible and returns `200`. `GET /api/provider/bookings/{booking}/messages/{message}/attachment` returns an authorized download. All require an Approved Provider on the owned booking and verify the child belongs to that booking. Validate attachment type and size, sanitize filenames, and approve read semantics and idempotent retry behavior. Direct or cross-booking messaging is outside scope.

## Booking deliveries

**Planned.** `GET /api/provider/bookings/{booking}/deliveries` returns the `200` paginated version list. `POST /api/provider/bookings/{booking}/deliveries` takes title, supported file or external link, allowed metadata and optional prior version/item reference. Validate same-booking references and file/content rules. Return `201` and preserve prior versions. `GET /api/provider/bookings/{booking}/deliveries/{delivery}` returns `200` detail. `GET /api/provider/bookings/{booking}/deliveries/{delivery}/file` returns an authorized download for an uploaded file. All require Approved ownership of the booking and delivery. Use `409` for disallowed booking states or version transitions. Exact lifecycle and versions use existing relationships where compatible. Formal revision requests are deferred.

## Finance

| Proposed method and path | Caller, input and validation | Response and rules |
| --- | --- | --- |
| `GET /api/provider/finance/summary` and `GET /api/provider/finance/payments` | Approved, own bookings and evidence. Date range and eligible evidence filters as approved. Payments paginated, bounded sorting. | `200` summary or list. Distinguish booking value from verified payments. Publish settlement metrics only after financial evidence rules are verified. |
| `GET /api/provider/finance/export` | Approved, same evidence filters and scope, bounded range, supported CSV/Excel format. | `200` download. `422` for unsupported range or format. Apply identical metric rules. |
| `POST /api/provider/finance/payments/{payment}/confirm-cash` | Approved, owned cash payment with eligible transition and approved confirmation evidence and idempotency inputs. | `200` permitted state transition and required audit or `409` on incompatible state. Route remains conditional on verified evidence and ownership. |

Online confirmation, refunds without separate authorization, wallets and payouts have no Provider route here.

## Reviews

**Planned.** `GET /api/provider/reviews` returns a `200` paginated owned list with validated rating/date filters and allowlisted sort. `GET /api/provider/reviews/summary` returns `200` rating aggregates over the approved filtered population. `POST /api/provider/reviews/{review}/reply` validates bounded reply content and returns `201` only when the Approved Provider owns the eligible review and has no existing reply. `409` for duplicate reply or incompatible review state. Respect moderation/anonymity and omit unrelated identity fields. Formal reporting is deferred.

## Operational alerts and activity

**Planned.** `GET /api/provider/alerts` returns `200` bounded transient operational alerts, with approved type/date filters if needed. `GET /api/provider/activity` returns a `200` paginated derived feed, with optional allowed event/date filters. Both require Approved ownership and omit foreign or sensitive event data. Email and reminders use compatible background delivery where approved. Durable inbox, persistent notification read state, push, SMS and guaranteed real-time delivery are outside this API plan.

## Dashboard and analytics

**Planned.** `GET /api/provider/dashboard` returns `200` configured KPI/card and chart data where verified, with at most eight cards and four widgets. Optional widget keys, date ranges and comparisons require allowlists and support checks. `GET /api/provider/dashboard/operational-queue` returns `200` prioritized, bounded action candidates with valid owned destinations. `GET /api/provider/analytics` returns `200` KPI, chart or period-comparison data based on verified metric definitions. `GET /api/provider/analytics/export` returns `200` financial or operational downloads aligned to the same definitions after date and format validation. All require Approved ownership. Metric keys, drill-downs, comparison eligibility and facets require contract approval. Keep preference storage frontend-local where backend persistence would require a new table.

**Proposed KPI and chart discovery — Requires Approval.** A read-only discovery contract would let Approved Providers find eligible KPI cards and chart widgets without requesting their values. Candidate metadata includes stable keys, metric definitions and units, supported filters and comparisons, reporting timezone and permitted drill-downs. Scope availability to the caller and retain the current eight-card and four-chart selection limits. Approve the endpoint path, request and response shapes, and handling of unavailable metrics before implementation.

## AI tools

**Proposed shared AI tool registry — Requires Approval.** Use a shared source of tool definitions for discovery and invocation. It would describe eligible tool identifiers, supported capabilities and input constraints, required evidence, and applicable authorization and entitlements. Provider discovery returns only tools available to the caller, without exposing internal configuration or other Providers’ data. Invocation rechecks the same authorization, ownership, evidence and approved entitlement rules on the server. Registry reuse boundaries, endpoint path and request and response shapes remain open.

**Planned.** `POST /api/provider/ai/{tool}` is a proposed allowlisted tool operation. Caller is Approved. Validate bounded text and owned resource/booking IDs, permitted date ranges and evidence sufficiency as applicable. Return `200` with advisory output or an explicit insufficient-evidence/unavailable state under an approved response contract. Use `422` for invalid input, `404` for out-of-scope records and `429` where a limiter is approved. Approve the exact tool keys, retention and limits before implementation. No AI call commits business data.

| Tool or operation | Input scope and output constraint |
| --- | --- |
| Listing description assistant | Owned listing facts, output a description draft. |
| Package creation assistant | Owned catalog components, output suggested combinations and explain validation limits. |
| Business performance analysis | Verified owned metrics and period, explain trends and evidence gaps. |
| Scheduling assistant | Owned hours and eligible resource context, propose options without reserving capacity. |
| Demand forecasting | Sufficient owned historical series, forecast with uncertainty and evidence limits. Booking history alone cannot show unmet demand. |
| Review and sentiment analysis | Eligible owned reviews, summarize sentiment and sample limits. |
| Customer communication assistant | Owned booking/thread context, output a draft without sending it. |
| Marketing assistant | Owned public listing/profile facts, draft copy without unsupported business claims. |
| Business recommendations | Verified owned operational evidence, propose actions for manual review. |
| Provider profile assistant | Owned profile fields, suggest improvements without writes. |
| Ownership-scoped business-data questions | Answer only with authorized, verified evidence and report gaps. |

Reuse `ai_sessions` and `ai_subscriptions` only after compatibility review. No unaudited external calls or unsupported financial claims.

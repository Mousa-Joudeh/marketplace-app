# Capture Provider REST API

This is the shipped Provider backend contract at baseline 9049f19. The [requirements](PROVIDER_REQUIREMENTS.md) define product rules, the [architecture](PROVIDER_ARCHITECTURE.md) covers security and deployment, and [future work](../FUTURE_WORK.md) tracks deferrals and release gates.

## Shared conventions

- Send Accept: application/json. First-party clients use Sanctum session cookies and CSRF. Get `/sanctum/csrf-cookie` before session writes and send the URL-decoded XSRF-TOKEN cookie in X-XSRF-TOKEN. Keep cookies and auth headers out of exported requests and logs.
- Protected routes derive ownership from the authenticated account and scope child records through their parent. Expect 401 for missing authentication on protected API routes, 403 for ineligible callers, 404 for missing or foreign records, 419 for CSRF failures, 422 for invalid input, 409 for state conflicts and 429 on throttled routes.
- Single resources and summaries use a data envelope. Resource collections use data, links and meta when paginated. Session and portfolio lists use data and meta with page, per_page, total and last_page. Activity uses cursor pagination. Preserve resource IDs as returned.
- Approved operations require an active Provider account and Admin-approved profile. Profile, portfolio and public visibility preserve the legacy eligibility exception for an approved profile with both provider_type and reviewed_at unset. Catalog, scheduling, bookings, finance, reviews, activity, dashboard and AI additionally enforce verified email at the route.

## Authentication and sessions

| Method and path | Inputs and result |
| --- | --- |
| GET `/sanctum/csrf-cookie` | 204 with SPA CSRF cookies as applicable. |
| POST `/login`, POST `/logout` | Shared Fortify. Login accepts email, password and optional remember, and returns 200 with two_factor. Logout invalidates the session and returns 204. |
| POST `/register`, GET `/api/user` | Shared registration returns 201. The authenticated user endpoint retains its shared response contract. |
| POST `/api/provider/register` | Guest with CSRF. Send name, display_name, city, email, provider_type (individual or business), password and password_confirmation. Server assigns the role. Returns 201 with approval_status=draft, email_verified=false and next_action=sign_in. Verification delivery is queued. |
| GET `/email/verify/{id}/{hash}` | Authenticated active Provider with the matching account and a valid signed link. Returns 204. HEAD is rejected. |
| POST `/email/verification-notification` | Active Provider, empty request. Returns 202 and queues delivery for an unverified account. Verification and resend are throttled. |
| POST `/forgot-password`, POST `/reset-password` | Shared guest routes. Intake accepts email and returns a generic 200 once queued. Intake and redemption are throttled. Redeem with email, token, password and password_confirmation. Success returns 200, consumes the token, revokes prior sessions and leaves the caller signed out. |
| PUT `/user/password`, POST `/user/confirm-password`, GET `/user/confirmed-password-status` | Shared password update and confirmation endpoints. Update and confirmation require the current password. |
| POST `/two-factor-challenge` | Pending MFA login. Send a TOTP or recovery code. Success returns 204. Recovery codes are single use. |
| POST `/user/two-factor-authentication`, POST `/user/confirmed-two-factor-authentication`, DELETE `/user/two-factor-authentication` | Shared Fortify MFA enrollment, confirmation and removal. Use recent password confirmation where required. |
| GET `/user/two-factor-qr-code`, GET `/user/two-factor-secret-key`, GET or POST `/user/recovery-codes` | Owner-only Fortify MFA setup and recovery code operations with password confirmation. Treat setup material like credentials. |
| GET `/api/provider/sessions`, DELETE `/api/provider/sessions/{session}` | Active Provider, own sessions. List defaults to 20, maximum 50. DELETE requires recent password confirmation and the opaque reference from the list. Returns 204, or 409 for the current session. Use logout to end the current session. |

## Onboarding and verification

| Method and path | Inputs and result |
| --- | --- |
| GET `/api/provider/onboarding` | Active Provider. Returns own application, readiness, document metadata and caller-visible decision reason where available. |
| PATCH `/api/provider/onboarding` | Verified Provider with an editable application. Supported fields are provider_type, legal_name, business_legal_name, business_registration_number and business_authority_basis. Returns 200. |
| POST `/api/provider/onboarding/documents`, DELETE `/api/provider/onboarding/documents/{document}` | Verified Provider with an editable application. POST accepts multipart type and file, up to 5 MiB in decoded JPEG, PNG or WebP. Returns 201 or 204. The slots are identity, business_registration and business_authorization. |
| POST `/api/provider/onboarding/submit` | Verified Provider with a complete draft or rejected application. Returns 200 with the new pending revision. Pending evidence freezes atomically. Incomplete evidence returns 422 and a locked transition returns 409. |
| GET `/api/admin/providers/{provider}/application` | Authorized Admin. Returns the application and current revision. |
| GET `/api/admin/providers/{provider}/application/{revision}/documents/{document}` | Authorized Admin. Downloads verified evidence for the current pending revision and records access. Absent, stale or invalid evidence returns 404. HEAD is rejected. |
| PATCH `/api/admin/providers/{provider}/approval` | Authorized Admin. Send status (approved or rejected), reason (up to 1,000 characters) and application_revision for managed applications. Returns 200 with data.id and data.approval_status. Stale revision or ineligible state returns 409. The decision and audited reason commit together. |

Identity is required for both types. Businesses also require registration evidence and an authority basis of named_in_registration or separate_authorization. The latter requires a separate authorization image. Approved legal identity and type are locked. Private storage keys are excluded from responses.

## Profile and portfolio

| Method and path | Inputs and result |
| --- | --- |
| GET or PATCH `/api/provider/profile` | Own operational profile. PATCH accepts display_name, city, district, tagline and bio. Returns 200. The profile includes completion and catalog-derived categories. |
| GET or POST `/api/provider/profile/portfolio` | Own operational portfolio. List supports media_type=image or video, page and per_page (maximum 50). Create requires title, media_type and matching image or video_url. Optional fields include description, sort_order and is_featured. Returns 200 or 201. |
| PATCH or DELETE `/api/provider/profile/portfolio/{item}` | Owned item. Returns 200 or 204. Use multipart POST with _method=PATCH for image replacement. Uploads use normalized images up to 5 MiB. Video uses supported YouTube or Vimeo links. |
| GET `/api/providers/{slug}`, GET `/api/providers/{slug}/portfolio`, GET `/api/providers/{slug}/portfolio/{item}/image` | Public profile, portfolio list and image under the eligible profile. Ineligible profiles or missing media return 404. Public fields exclude direct contact details and private evidence. |

## Spaces, services, equipment and packages

GET /api/provider/categories returns active, non-deleted categories for an active, email-verified, Admin-approved Provider. Each data item has id and name only. The response includes links and meta. Results are ordered by sort_order then id. Optional search is a literal substring of name or slug (up to 100 characters). Page must be 1–10,000 and per_page 1–50 (default 15). Unsupported or invalid query inputs return 422. Use the returned id as category_id. Catalog creation and updates validate the selected category again when saving.

**Implemented in M2.** All routes in this section and the next two require an active, email-verified, Admin-approved Provider. IDs must be numeric and in the caller's scope. JSON lists use Laravel resource pagination with data, links and meta. Catalog collections accept search (title and slug where available), status, category_id, page, per_page (default 15, maximum 50), and sort (created_at, updated_at, title, or a minus prefix for descending). The default is descending created_at with an ID tie-breaker.

| Resource under `/api/provider` | Methods | Inputs and effects |
| --- | --- | --- |
| /spaces | GET and POST on the collection. GET, PATCH and DELETE on /{id}. | Required title, category_id, address, city and capacity. Supply a positive hourly_rate, daily_rate or both. |
| /services | Same CRUD methods. | Required title, category_id, service_kind, price, pricing_unit (fixed/hourly) and location_mode (remote/onsite/customer_location). Only onsite may link an owned space_id. |
| /equipment | Same CRUD methods. | Required title, category_id, stock_quantity and addon_price. Optional out_of_service_quantity and Provider-unique inventory_code. Inventory has no independent publishing or booking. |
| /packages | Same CRUD methods. | Required title, category_id, deliverables and price. POST also takes items, with at least one included item. PATCH updates package fields. |
| /spaces/{id}/equipment, /services/{id}/equipment, /packages/{id}/items | PUT | Replaces up to 50 items atomically and returns the ordered composition. |

Each composition item takes id (the resource ID), quantity and is_optional. Package items take type (spaces, services or equipment) and may set duration_minutes. Spaces and Services reserve one exclusive resource per line. Equipment quantities are bounded by usable stock. Optional items can provide addon_price and addon_pricing_unit (per_booking/per_hour) together. Included items carry no separate charge. Optional notes and sort_order are supported. Prices use JOD with up to three decimal places.

New records start in draft. Admin alone publishes a bookable listing. Full readiness applies to new and Provider-edited records and requires valid resources, an active category and 1–10 listing images, including 1–10 images for each attached Equipment record. A Provider mutation demotes the published listing and affected published dependents atomically. Untouched legacy records retain legacy Admin publication rules. Deletion archives the row, preserving historical references, and returns 409 while live catalog dependents or future confirmed reservations require it.

## Catalog images

**Implemented in M2.** GET `/api/provider/catalog/{type}/{item}/images` lists image metadata and preview URLs. POST uploads a single file and returns 201. On /{image}, GET streams authorized bytes, PATCH updates or replaces, and DELETE removes with 204. Use POST with _method=PATCH for multipart replacement. Uploads accept decoded JPEG, PNG or WebP up to 5 MiB. Optional metadata includes sort_order, is_cover, alt_text and caption. Drafts may have no images. The tenth image is the cap, and removing the last image from a published listing returns it to draft. Responses omit storage keys.

## Availability and scheduling

| Method and path | Inputs and effects |
| --- | --- |
| GET `/api/provider/availability` | Paginated active rules. Optional resource_type and resource_id, kind, and an inclusive from/until date pair (up to 31 days). |
| POST `/api/provider/availability` | Creates a Provider default rule or an owned Space, Service or Package rule when resource_type and resource_id are supplied. |
| PATCH or DELETE `/api/provider/availability/{rule}` | Updates a rule in its existing scope or deactivates it. Returns 409 if the change would reduce hours used by a confirmed reservation. |
| GET `/api/provider/availability/slots` | Requires resource_type, resource_id, unit and inclusive from/until dates (YYYY-MM-DD, up to 31 days). Hourly requests require duration_minutes in 30-minute increments. Fixed requests use the configured duration rounded up to the grid, or require duration_minutes if none is configured. Daily requests omit duration_minutes and return the working intervals for each available day. |

Weekly hours use ISO weekdays (1 is Monday), Asia/Amman start_time/end_time (HH:mm), and optional inclusive effective_from/effective_until dates. Dated extra_open and blocked rules require offset-bearing starts_at and ends_at timestamps, stored in UTC. Resource weekly hours replace Provider weekly hours when applicable. Extra openings are combined across both scopes, and blocks are subtracted last. Slots return offset-bearing timestamps and the business timezone. Intervals are half-open. Daily Space bookings use all effective working intervals on the local date.

Package slots evaluate included resources at a shared start, with per-component durations and concurrent Equipment stock. Timed remote Services have capacity one per Service. Confirmed booking snapshots consume capacity. Pending requests and slot reads do not reserve inventory. Booking acceptance rechecks full capacity, including optional selections, under the Provider scheduling lock.

## Bookings and files

| Method and path | Inputs and result |
| --- | --- |
| GET `/api/provider/bookings`, GET `/api/provider/bookings/{booking}` | Owned list and detail. List filters on literal reference search, status and optional from/until by creation date. Sort by created_at or starts_at, with a minus prefix for descending. Detail includes existing booking and item snapshots. |
| POST `/api/provider/bookings/{booking}/accept`, POST `/api/provider/bookings/{booking}/reject` | Owned pending booking. Accept has an empty body. Reject accepts optional reason up to 1,000 characters. Returns 200. Confirmation checks selected resources and snapshots deadlines under lock. State or capacity conflicts return 409. |
| GET `/api/provider/bookings/export` | Owned CSV using list filters without pagination. Requires from and until. |
| GET or POST `/api/provider/bookings/{booking}/messages` | Paginated owned thread and message creation. Send client_message_id (UUID), at least one of body (up to 4,000 characters) and attachment (one file), and optional same-booking reply_to_message_id. New message returns 201, an identical retry returns 200, and reuse for different content returns 409. |
| PATCH `/api/provider/bookings/{booking}/messages/{message}/read`, GET `/api/provider/bookings/{booking}/messages/{message}/attachment` | Mark a customer message read idempotently with 200, or download the owned message attachment. |
| GET or POST `/api/provider/bookings/{booking}/deliveries` | Paginated version history and creation. Create on a confirmed booking with title, delivery_type (draft or final), file or credential-free HTTPS external_url, optional notes, and optional same-booking booking_item_id and previous_delivery_id. Returns 201. Invalid version transitions return 409. |
| GET `/api/provider/bookings/{booking}/deliveries/{delivery}`, GET `/api/provider/bookings/{booking}/deliveries/{delivery}/file` | Owned version detail or attachment download for uploaded versions. Prior versions remain available. |

Booking, message, delivery and review lists default to 25 per page, with a maximum of 50. Booking attachments and uploaded deliveries accept PDF, JPEG or PNG up to 10 MiB. Authorized bytes are served as private, non-cacheable attachments. Confirmed cancellation and verified payment evidence are [release gates](../FUTURE_WORK.md#release-gates). Completion belongs to the Customer Booking workflow and remains an integration follow-up. Internal notes, formal rescheduling and formal revision requests are tracked in future work.

## Finance and CSV

GET `/api/provider/finance/summary` returns data with from, until, timezone, currency, booking_count, booking_value and settlement_status. Booking value sums owned JOD bookings currently confirmed or completed, using confirmed_at in the selected period. It is reported as a decimal string with three fractional digits. Settlement status is unavailable.

GET `/api/provider/finance/export` uses that same population and reports booking reference, status, UTC confirmation time, currency and booking value. Booking exports use created_at for date filtering. Both use inclusive Asia/Amman dates in YYYY-MM-DD, converted to a half-open UTC range, with a maximum of 366 days. Exports accept format=csv, reject more than 10,000 rows with 422, and escape spreadsheet formula prefixes. Payment history, cash confirmation and Excel exports remain open.

## Reviews, activity and dashboard

| Method and path | Inputs and result |
| --- | --- |
| GET `/api/provider/reviews`, GET `/api/provider/reviews/summary` | Owned published reviews, optionally filtered by rating 1–5 and from/until. List also accepts pagination and sort by created_at or rating, with a minus prefix for descending. Summary returns count, average_rating and distribution. |
| POST `/api/provider/reviews/{review}/reply` | Submit one plain-text reply up to 2,000 characters for an eligible owned review. Returns 201 or 409 for an existing reply or changed state. |
| GET `/api/provider/alerts`, GET `/api/provider/dashboard/operational-queue` | Same bounded list of up to 25 owned actions. Optional type filters delivery_overdue, delivery_due, pending_booking, unread_thread or unanswered_review. |
| GET `/api/provider/activity` | Cursor-paginated feed of allowlisted events on owned bookings, deliveries and published reviews. Supports type, from/until, per_page and cursor. |
| GET `/api/provider/dashboard/registry` | Returns timezone, limits, default selections, KPI and chart definitions, comparison support and drill-down metadata. |
| GET `/api/provider/dashboard`, GET `/api/provider/analytics` | Same report, with optional from/until, compare=previous, up to eight distinct kpi_ids and four distinct chart_ids. Default period is the last 30 local calendar days through today. Returns period, previous_period, timezone, settlement_status, kpis and charts. Comparisons apply to supported metrics. |
| GET `/api/provider/analytics/export` | Requires from, until and report=bookings or booking_value. Uses the corresponding booking or finance CSV contract. |

## AI tools

GET `/api/provider/ai/tools` returns the tool registry for an eligible caller with quota and configured upstream access, or an empty data array. POST `/api/provider/ai/{tool}` uses the same registry to validate inputs and ownership. It returns state=completed with advice and evidence, or state=insufficient_evidence with empty advice and evidence. Invocation needs one active owned trial entitlement, checks quota atomically before an upstream attempt, and can return 403 for unavailable entitlement, 429 for quota or throttling, 503 for missing configuration and 502 for upstream failure or unusable advice. Advice performs no business writes. Booking value stays in caller-visible evidence and outside the upstream prompt.

| Tool keys | Evidence |
| --- | --- |
| listing-description, package-creation, provider-profile, marketing | Scoped catalog, components or profile facts. |
| business-performance, business-recommendations, business-data-question | Owned metrics, period and operational evidence. |
| scheduling, demand-forecast | Owned slot candidates or sufficient recorded booking history. Forecasts describe recorded bookings. |
| review-sentiment, customer-communication | Published rating aggregates or owned booking facts. |

Use the registry for accepted input keys and a maximum text length of 2,000 characters. AI trial provisioning, paid access, retention and deployment gates are tracked in [future work](../FUTURE_WORK.md).

# Capture Provider Backend Requirements

These are approved product rules for the Provider backend. Approval of a requirement does not authorize an implementation, route, dependency, or schema change. The preparation baseline is `61e5189`. **Implemented** identifies verified baseline behavior, **Planned** identifies approved scope still to build, **Deferred** identifies work outside the current MVP, and **Requires Approval** identifies unresolved contracts or separately controlled changes.

Use the [architecture](PROVIDER_ARCHITECTURE.md) for engineering boundaries, the [API plan](PROVIDER_API.md) for operation contracts, and [future work](../FUTURE_WORK.md) for deferred work and release gates.

## 1. Authentication and account management

- **Planned.** Separate Provider registration supports individual and business types. The server assigns the Provider role. Verify email and support login, logout, remember me, password recovery, optional two-factor authentication and recovery codes. Offer session management where compatible.
- **Planned.** An active, signed-in Provider who is pending or rejected can use onboarding, subject to email-verification gates. A rejected Provider can correct and resubmit. Approved dashboard and catalog access require an active, verified Provider account with Admin approval. Suspended or inactive accounts cannot perform protected operations.
- **Planned.** Lock legal identity and provider type after approval. Preserve historical business records on account closure. **Deferred:** closure requests requiring unsupported persistence.
- **Implemented subset.** Shared Fortify handles login, logout, MFA and password-reset submissions. Provider registration and email verification are absent from the baseline. Live password-reset delivery and security verification remain open.

## 2. Profile and verification

- **Planned.** Manage a public business profile and show profile completion. Permit public business profile edits directly for the MVP. Hide direct public contact details and keep booking communication on the platform.
- **Planned.** Collect private identity evidence using a fixed requirement set by Provider type. Business Providers also supply registration evidence. Freeze submitted evidence while pending. Give authorized Admins controlled access. Approval and rejection must persist the decision, reason and required audit evidence atomically. Rejection opens correction and resubmission.
- **Planned.** Derive Provider categories from supported catalog relationships. Manage portfolio entries and external video links where the schema supports them. Direct video uploads are outside scope.
- **Requires Approval.** Confirm evidence storage, required document matrix, completion rules, reason persistence and file lifecycle before implementation. **Deferred:** independent category selection, arbitrary evidence and submission history, and public profile moderation.

## 3. Catalog management

- **Planned.** Support ownership-scoped CRUD, where permitted, for Spaces, Services, Equipment, Packages and catalog images. Spaces use hourly or daily pricing. Services use fixed or hourly pricing and may be remote, at the Provider location or at the customer location where compatible.
- **Planned.** Equipment supports included and paid add-ons in supported catalog combinations. Equipment has no independent booking flow. Packages allow any valid nonempty combination of Spaces, Services and Equipment. Reuse `package_items` for multiple items, quantities and durations.
- **Planned.** Use JOD only. Enforce 1–10 catalog images, up to 5 MB each, in JPEG, PNG or WebP. Align the draft and readiness contract with image management so image deletion or replacement cannot leave a publishable listing below the minimum.
- **Planned.** Start new listings as drafts. Admin alone can publish, subject to eligibility and readiness. Edit operations on a published listing must return it to draft atomically, including nested image, equipment and package component mutations. A change to shared Equipment that affects a published listing must trigger atomic demotion of the affected listing with the Equipment edit. The exact dependency traversal, material changes and affected listing set require approval. Preserve historical booking references during deletion or archival. Use Eloquent `SoftDeletes` on applicable models where the existing schema and lifecycle support it. Verify compatibility before introducing soft deletion on any additional model.
- **Requires Approval.** Confirm image write and deletion semantics, compatibility of pricing/location combinations, and equipment's publication relationship to bookable listings. **Deferred:** discounts and listing duplication.

## 4. Availability and scheduling

- **Planned.** Reuse existing availability infrastructure for Provider defaults and resource-specific working hours and 30-minute booking slots. Daily bookings respect working hours. Support remote capacity and deadlines where existing data can represent them.
- **Planned.** Pending bookings do not reserve confirmed capacity. Recheck conflicts during confirmation inside a transaction. Concurrent acceptance must prevent conflicting confirmations. Validate package components atomically.
- **Planned.** Store instants in UTC and compute business availability in Asia/Amman. Treat AI scheduling recommendations and demand forecasts as advisory.
- **Requires Approval.** Resolve precedence of working-hour rules, slot boundary handling, remote capacity/deadlines and advanced settings against the actual schema. **Deferred:** recurrence, staff scheduling and external calendars where new persistence is needed.

## 5. Booking operations

- **Planned.** List and show owned bookings with search, filters, sorting and pagination. Providers manually accept or reject pending bookings. Customers confirm completion. Preserve booking price and item snapshots.
- **Requires Approval — release blocker.** Confirmed cancellation remains Admin-only. Approve and verify the Admin cancellation workflow separately before release. The Provider API has no confirmed cancellation operation.
- **Planned.** Messaging is booking-based. Support attachments and read state within existing schema limits. The verified booking-message schema stores one set of attachment fields per message, so each message can carry at most one attachment. Support delivery files, external links and multiple versions via compatible relationships. Keep internal booking notes private, subject to approved column changes. Provide CSV and Excel exports where feasible.
- **Deferred.** Formal rescheduling and formal delivery revision requests.

## 6. Finance, reviews and notifications

### Finance

- **Planned.** Report revenue and booking financial summaries with date filters and exports. Use verified payment evidence for financial claims. Booking value and settled revenue are distinct measures.
- **Requires Approval — release blocker.** Verify payment evidence, including eligible states, dates, charge/refund handling and reconciliation rules. Provider cash confirmation is conditional on ownership, eligible payment state and durable audit evidence. Online payment confirmation is outside Provider authority. Refunds require separately authorized workflows.
- **Deferred.** Wallets, payouts and settlement ledgers.

### Reviews

- **Planned.** Show owned reviews, filters and rating summaries. Permit a single Provider reply where supported. AI sentiment analysis is advisory.
- **Deferred.** Formal review reporting.

### Notifications

- **Planned.** Transient operational alerts and a derived activity feed. Support email and reminders where compatible. Claim real-time behavior only after its infrastructure is verified.
- **Deferred.** Durable inbox, persistent notification read state, push subscriptions and SMS.

## 7. Provider Business Command Center

- **Planned.** Provide at most eight configurable KPI cards and four configurable chart widgets. Support verified analytics, supported period comparisons, the Smart Operational Queue, dashboard customization, activity summaries, and financial and operational exports. Keep dashboard preferences frontend-local when a new table would be needed.
- **Planned advisory AI.** Listing description assistant, package creation assistant, business performance analysis, scheduling assistant, demand forecasting, review and sentiment analysis, customer communication assistant, marketing assistant, business recommendations, and Provider profile assistant. Support ownership-scoped business-data questions where compatible.
- **Planned AI access.** Offer a free trial for eligible Providers and a paid subscription for continued access under approved AI entitlements. Trial eligibility, duration and limits, subscription pricing and lifecycle, usage enforcement and the billing contract require approval. Existing AI subscription data is a candidate for reuse, subject to compatibility review.
- **Required AI safeguards.** Use ownership-scoped evidence. Restrict responses to advice and drafts, with all business writes performed through separate authorized actions. Exclude unauthorized cross-provider data, fabricated metrics and unsupported financial claims. Forecast only when historical evidence is sufficient. Booking history does not establish unmet market demand. Reuse `ai_sessions` and `ai_subscriptions` only where ownership, retention and usage rules are compatible.
- **Requires Approval.** Confirm the metric registry, comparison eligibility, queue ranking, export support and AI input/output contracts before implementation.

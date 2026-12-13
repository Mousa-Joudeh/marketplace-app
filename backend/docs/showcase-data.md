# Showcase data

## Preflight and isolation

The showcase seeder starts with a fail-closed, read-only preflight. The dedicated Laravel connection is `showcase`, with MySQL 8.0.46 at `127.0.0.1:3307`, schema `marketplace_app_showcase`, and a local `marketplace_showcase` account. Future provisioning must grant access only to that schema and use separate showcase media storage. Keep credentials in local secret storage. Keep development, isolated tests, and production on their own connections.

Once provisioning is separately approved and configured, run `php artisan db:seed --class=ShowcaseSeeder --database=showcase`. The preflight checks the configured target and verifies the schema, authenticated account, and version on the write connection. It refuses the default connection, an absent configuration, and unapproved identities. After the guard passes, the core seeders share one transaction and a database advisory lock. Verify a restorable backup before replacing an existing showcase and obtain separate approval for provisioning, writes, or activation.

## Coverage checklist

| Existing tables | Required scenarios |
|---|---|
| `users`, `provider_profiles` | Admin, customer, individual and business provider. Active and suspended accounts, verification and moderation states, privacy and preferences, public eligibility and cross-owner denials. |
| `categories`, `spaces`, `services`, `packages`, `equipment`, `catalog_images`, `provider_portfolio_items` | Published and ineligible inventory, approved categories, pricing and add-ons, portfolio media and missing images, locale-dependent search, sorting, filters, and pagination. |
| `space_equipment`, `service_equipment`, `package_items`, `availabilities` | Included and optional components, quantities, block and open time, conflicting slots, rule ownership. |
| `projects`, `project_assets`, `favorites`, `favorite_items` | Draft, in-progress, completed and archived projects, duplication, linked bookings, asset access, saved and removed items. |
| `bookings`, `booking_items`, `booking_messages`, `booking_deliveries` | Pending, confirmed, completed, cancelled and rejected bookings, quote snapshots, unread and read messages, draft and final deliveries, approval and revision. |
| `payments`, `reviews` | Charges and refunds, pending and failed attempts, reconciled totals, eligible reviews, published and hidden reviews, anonymous reviews and provider replies. |
| `ai_subscriptions`, `ai_sessions`, `page_visits`, `marketplace_activity_events`, `admin_dashboard_preferences` | Supported AI plans, tools, outcomes and feedback, visit devices, recorded operations and reporting preferences. Derive dashboard totals from source records. |
| `passkeys`, `password_reset_tokens`, `sessions`, `personal_access_tokens`, `migrations`, `cache`, `cache_locks`, `jobs`, `job_batches`, `failed_jobs` | Laravel-managed records. Verify applicable workflows in tests and exclude synthetic infrastructure and authentication records from the dataset. |

Verify the Admin and Provider dashboard registries against their APIs, including booked value and qualifying bookings, conversion and participation counts where exposed, status mix, weekday/hour heatmaps, period comparisons, reviews, AI usage and operational queues. Verify Customer discovery, project, quote, booking and review journeys at the API and implemented UI boundaries. Include zero results, a normal account, a high-volume account, boundary timestamps, stable pagination and ineligible/unauthorized outcomes.

## Generation and activation

- Use an explicit demo date and deterministic seed for an eight-year history. Weight the latest 7, 30 and 90 days and their preceding comparison periods. Generate older cohorts and seasonality without backdating dependencies.
- Target 150 eligible independent creatives, 60 eligible companies, 1,000 customers and about 20 additional eligibility and moderation accounts. Build 180 spaces, 500 services, 200 packages, 350 equipment records and about 1,000 portfolio items. Generate 10,000 bookings, up to 5,000 eligible reviews, roughly 600 projects, 3,000 AI sessions and 100,000 visits. Derive dependent records from parent scenarios.
- Use fictional Arabic and English content with varied lengths, specialties, Jordanian locations and JOD prices. Use existing Eloquent models and reuse `UserFactory` where useful. Preserve authorization and eligibility. Check ownership, chronological consistency, and financial reconciliation before activation.
- Prioritize relevant and diverse catalog and portfolio photographs. Record a source URL and license alongside each reusable asset. Use the existing media paths and avoid associating identifiable portraits with fictional people.
- Document demo accounts by role and scenario. Supply development credentials separately. Keep queue jobs, mail, payment and AI integrations isolated from external services.
- After separate approval, implement account/catalog fixtures, historical operations, then scale and verify. Activate the isolated showcase only after validation. Resume live Creatives visual corrections against the activated data.

## Core fixtures (M2)

Use the fixed UTC anchor 2026-12-13 for repeatable cohorts. Core fixtures provide 1,000 customers, 210 operational providers, 20 non-public provider scenarios, one administrator, and the approved catalog volumes. Fixture accounts use reserved example email addresses and random initial passwords. Establish demo credentials separately during activation.

Catalog fixtures persist as drafts or archived drafts during M2. The fixture plan identifies intended published and hidden listings, which require real managed media and existing publish-readiness checks before activation. Pending and reviewed applications represent historical states. No evidence documents are fabricated. Customer workspaces, bookings, analytics and other history follow after the catalog and account anchors are in place.

The feature test only exercises writes inside a rollback transaction after the project test harness verifies the isolated MySQL server, schema, account, and grants.

## Historical fixtures (M3)

After M2 persistence verification and media-backed publication, run the guarded `ShowcaseBookingsSeeder` entry point to load workspace, booking history, and analytics in one transaction. Core seeding refuses to overwrite published or hidden showcase listings or existing showcase bookings. History refuses to run without eligible showcase listings and verified customers.

The plan targets 10,000 bookings, 5,000 reviews, 600 projects, 3,000 offline AI sessions and 100,000 visits. Bookings have owned hourly and daily space, standalone service, and package snapshots, non-overlapping reservations, balanced JOD charges and linked refunds. Completed bookings have a reviewed booking-level final delivery before a review can be created. Future confirmed bookings use the M2 Tuesday opening. Historical slots use explicit showcase availability and respect the provider, customer and listing creation dates. Visits and account cohorts span eight years. Booking age is capped by the actual fixture catalog release dates. No gateway, mail, or AI action runs.

Before activation:

- Run the skipped M2 persistence and repeat-run test and execute the full M3 pipeline in a verified isolated MySQL transaction. Verify foreign keys, payment reconciliation, availability and ownership, period comparisons, scoped media, and repeated runs.
- Attach managed catalog media and run publication readiness checks. Check uploaded delivery files and the explicitly labeled photographic external delivery examples.
- Verify the expanded booking and media scenarios end to end. Paid subscription reporting uses offline records and does not grant trial invocation access. Remaining registered audit-event types still require supporting fixtures.
- Keep activation separate, then resume live Creatives visual corrections.

## Media and publication (M4)

Use existing photography for the demo. Build galleries per listing in the manifest, ordered by establishing shot, workflow, and detail. Vary portrait and landscape frames and gallery length. Match equipment to the actual kit type and use stock work samples, studio scenes, and craft details for fictional portfolios. Exclude identifiable portraits used as fictional profile photos, visible third-party branding where practical, and images that imply endorsement or represent a real venue as the advertised Jordanian property.

### Sourcing shortlist

These source pages are starting points for visual and rights review. Keep the canonical page URL and license identifier in the local manifest. Review assets under the [Pexels license](https://www.pexels.com/license/) or the [Unsplash license](https://unsplash.com/license/).

| Showcase use | Candidate stock photographs |
|---|---|
| Daylight rooms and cyclorama galleries | [Sunlit industrial interior](https://www.pexels.com/photo/sunlit-industrial-interior-with-large-windows-30335238/), [empty photo studio](https://www.pexels.com/photo/an-empty-photography-studio-16495457/), [photoshoot-ready set](https://www.pexels.com/photo/studio-ready-for-a-photoshoot-6989087/) |
| Podcast spaces, recording services, and audio kits | [Recording setup](https://www.pexels.com/photo/professional-podcast-setup-with-microphone-and-headphones-38125420/), [studio equipment detail](https://www.pexels.com/photo/an-audio-equipments-inside-the-studio-7586656/) |
| Product packages and portfolio still life | [Blank bottle and vases](https://www.pexels.com/photo/blank-bottle-of-skin-care-product-arranged-on-table-with-various-vases-7319128/), [minimal product display](https://www.pexels.com/photo/minimalist-skincare-product-display-34159014/) |
| Editing services and camera or lighting inventory | [Editing workstation](https://www.pexels.com/photo/professional-video-editing-interface-on-computer-screen-31718971/), [camera support](https://www.pexels.com/photo/close-up-of-a-camera-on-a-tripod-26628634/), [studio softbox](https://www.pexels.com/photo/professional-studio-lighting-setup-with-softbox-28772535/), [studio equipment setup](https://www.pexels.com/photo/professional-photography-studio-equipment-setup-29877910/) |

### Import and review checklist

- Provision the source folder and two private media roots only once provisioning is authorized. Use `storage/app/private/showcase-source/` for flat JPG, PNG or WebP files and `manifest.json`. In the isolated runtime, point `provider-catalog` to `storage/app/private/showcase-media/catalog` and `provider-portfolio` to `storage/app/private/showcase-media/portfolio`. Keep the source folder, media, and manifest outside Git.
- Supply a JSON array with one object per slot. Example: `{"kind":"spaces","target":"showcase-spaces-0001","position":0,"file":"daylight-room.webp","title":"Sunlit studio with tall windows","source":"https://www.pexels.com/photo/sunlit-industrial-interior-with-large-windows-30335238/","license":"pexels"}`. Use listing slugs for spaces, services, and packages, inventory codes for equipment, and the showcase provider slug for a portfolio. Start each gallery at position zero. Curate distinct covers and use the same photo at most twice. The importer normalizes validated local images to WebP up to 1920 pixels on the longest side, uses owner-scoped storage keys, and rejects conflicting slots. Portfolio titles label the photos as stock examples.
- After the isolated target and fixture writes are authorized, run `php artisan db:seed --class=ShowcaseMediaSeeder --database=showcase`, then `php artisan db:seed --class=ShowcasePublicationSeeder --database=showcase`. Publication verifies image ownership, files, gallery covers, catalog readiness, and portfolio coverage. It uses the existing admin publish/hide transitions. Planned drafts and archived listings retain their state. The shortlist alone cannot satisfy the full manifest or the 1,000-image portfolio target.
- Retry the identical manifest after a failure. Content-addressed files written before a rollback can be reused. Leave orphan cleanup to a separately approved media reconciliation so a failed seed cannot delete files.
- Keep activation blocked until **all** M3 scenarios above, M2 persistence and repeatability, M3 database reconciliation, full curated media coverage, and live publication/API checks pass. Supported but unseeded scenarios are mandatory completion work.

## Completion status

The staged pilot contains 13 manually reviewed WebPs across spaces, services, packages, equipment, and two portfolio roles. Its local manifest records exact assignments, source pages and license identifiers. The 1,000-image portfolio requirement and complete catalog galleries remain mandatory. Do not repeat or reassign the pilot photographs to inflate coverage. The source folder is ignored by Git.

The expanded history plan includes daily, service and package bookings, nested equipment and optional item snapshots, uploaded booking-item drafts, message attachments and edit metadata, shared project assets, review media, and project-linked, multi-turn trial sessions. File-backed examples require the existing `local` disk to point to the separately provisioned `showcase-media/local` root. The fixtures use the staged softbox photograph as an explicitly labeled stock reference.

The legacy runner on port 33319 is absent. The dedicated verification schema on port 3307 passed scoped-grant and cross-schema denial checks. Core fixtures persisted and reran inside a rolled-back transaction. Full snapshot reconciliation still requires a complete media bank and published verification dataset. The snapshot verifier checks ownership, chronology, booking snapshots, financial totals and exact history counts. Verify full publication, repeatability and reporting before activation.

## Provisioning proposal for approval

Observed instance: Oracle MySQL Community Server 8.0.46, `127.0.0.1:3307`, UUID `32fd4b9c-cefd-11f1-a4b1-e02e0b4c3b63`, `partial_revokes=OFF`. The Windows MySQL80 service is running. The XAMPP listener on 3306 is separate. The 33319 runner profile and listener are absent. The development account is scoped to `marketplace_app_dev` and cannot provision schemas or accounts. A new installation is unnecessary for schema and account isolation. Both new schemas would share the 3307 process and its resources.

After approval, use an authorized local DBA session. Connect over TCP with the MySQL 8.0 client, prompt for the DBA password, and confirm the expected identity and absence of both targets and accounts before each provisioning step. Capture generated passwords privately.

```sql
SELECT @@server_uuid, @@port, @@version, @@bind_address, @@partial_revokes, CURRENT_USER();
SELECT SCHEMA_NAME FROM information_schema.SCHEMATA
WHERE SCHEMA_NAME IN ('marketplace_app_showcase', 'marketplace_app_showcase_test');
SELECT User, Host FROM mysql.user
WHERE User IN ('marketplace_showcase', 'marketplace_showcase_test');
SHOW CREATE DATABASE marketplace_app_dev;

CREATE DATABASE marketplace_app_showcase CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE marketplace_app_showcase_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'marketplace_showcase'@'127.0.0.1' IDENTIFIED BY RANDOM PASSWORD;
CREATE USER 'marketplace_showcase_test'@'127.0.0.1' IDENTIFIED BY RANDOM PASSWORD;
GRANT SELECT, INSERT, UPDATE ON `marketplace\_app\_showcase`.* TO 'marketplace_showcase'@'127.0.0.1';
GRANT SELECT, INSERT, UPDATE ON `marketplace\_app\_showcase\_test`.* TO 'marketplace_showcase_test'@'127.0.0.1';
SHOW GRANTS FOR 'marketplace_showcase'@'127.0.0.1';
SHOW GRANTS FOR 'marketplace_showcase_test'@'127.0.0.1';
```

Skip all creation if either target or account already exists. Verify the development collation and use it in the CREATE statements if different. Bootstrap only the two newly created targets using the schema-only export and migration ledger below. Use a DBA identity authorized for this local instance. Do not log passwords or load sample data during bootstrap.

```powershell
$bin = 'C:/Program Files/MySQL/MySQL Server 8.0/bin'
$dba = Read-Host 'Authorized local DBA username'
$schema = Join-Path $env:TEMP 'capture-showcase-schema.sql'
$ledger = Join-Path $env:TEMP 'capture-showcase-migrations.sql'
& "$bin/mysqldump.exe" --protocol=TCP --host=127.0.0.1 --port=3307 "--user=$dba" --password --no-data --skip-add-drop-table --skip-triggers --no-tablespaces --skip-lock-tables --skip-add-locks --set-gtid-purged=OFF "--result-file=$schema" marketplace_app_dev
if ($LASTEXITCODE) { throw 'Schema export failed' }
& "$bin/mysqldump.exe" --protocol=TCP --host=127.0.0.1 --port=3307 "--user=$dba" --password --no-create-info --skip-triggers --no-tablespaces --skip-lock-tables --skip-add-locks --set-gtid-purged=OFF "--result-file=$ledger" marketplace_app_dev migrations
if ($LASTEXITCODE) { throw 'Ledger export failed' }
foreach ($target in @('marketplace_app_showcase', 'marketplace_app_showcase_test')) {
    foreach ($file in @($schema, $ledger)) {
        $source = $file.Replace('\', '/')
        & "$bin/mysql.exe" --protocol=TCP --host=127.0.0.1 --port=3307 "--user=$dba" --password "--database=$target" "--execute=source $source"
        if ($LASTEXITCODE) { throw "Bootstrap stopped at $target" }
    }
}
```

Before loading either export, review it for unexpected schema qualifiers, `USE`, `DROP`, or non-ledger data statements. Verify the target is still empty and inspect backup readiness. After bootstrap, confirm the restricted account's effective schema, engine, UUID, grants, and denied cross-schema access. Wire the isolated test environment with `DB_HOST=127.0.0.1`, `DB_PORT=3307`, `DB_DATABASE=marketplace_app_showcase_test`, and matching `CONCURRENCY_TEST_DB_PORT`, `CONCURRENCY_TEST_DB_DATABASE`, and `CONCURRENCY_TEST_DB_SERVER_UUID`. Supply credentials privately. Keep the original isolated test database untouched.

The curated source bank contains 37 distinct WebPs. The complete bank remains required. Paid reporting uses the supported creator and studio plans. Audit fixtures include account status transitions, privacy requests and decisions, plus project and booking file access. Email change, private evidence access, asset unshare and category deletion still require supported fixture histories.

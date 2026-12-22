# Showcase data — historical record

The Showcase seeders and their dedicated Oracle MySQL environment have been retired. Current tests use small fixtures on XAMPP MariaDB. See the [backend test instructions](../README.md#capture-backend-tests).

## Recorded verification

- The earlier isolated Oracle MySQL 8.0.46 verification schema passed scoped-grant and cross-schema denial checks.
- Core fixtures were persisted and rerun inside a rolled-back transaction.
- The curated source bank contained 37 distinct WebP files. Full media-backed publication and full snapshot reconciliation were still pending.
- The historical plan targeted 10,000 bookings, 5,000 reviews, 600 projects, 3,000 offline AI sessions and 100,000 visits. These were fixture targets.
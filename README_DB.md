# Database Handoff (`db1` / `db2`)

## Deliverables Included
- `schema.sql` — Canonical Nawel schema: categories, subcategories, image/tags metadata, carts, confirmation fields, and orders.
- `sql/schema.sql` — Same schema with the sample IT catalog and product image URLs.
- `sql/seed_products.sql` — Adds the complementary catalog and associates the image files in `product-images/`.
- `migrations/20261206_nawel_schema.sql` — Transactional migration from the previous application schema; preserves existing users, products, carts, and orders.
- `replication_setup.md` — Streaming replication configuration and `pg_basebackup` steps.
- `promote.sh` — Promotes standby (`db2`) to primary (`chmod +x promote.sh`).
- `demote.sh` — Rewinds/re-syncs returning node (`db1`) to follow current primary (`chmod +x demote.sh`).

## Applying the Schema
- New database: run `schema.sql` (or `sql/schema.sql` for the seeded IT catalog). Then run `sql/seed_products.sql` to add the complementary categories and products.
- Existing database: take a database backup, then run `migrations/20261206_nawel_schema.sql` once against the primary. The migration runs in a transaction and records its version in `schema_migrations`.
- Existing products with empty image URLs: run `sql/backfill_product_images.sql` against the primary. It only fills missing URLs and leaves existing image choices unchanged.
- Database roles and passwords are provisioned separately; schema files contain no role passwords.

## Connection Info for Backend & Lead
- Hostname: `db-primary.shop.lan` (updated by Lead/watchdog on failover)
- Database: `postgres` (or agreed DB name)
- App user: `shop_app`
- Replication user: `replicator` (slot: `replica_slot`)

## Quick Script Usage
- Promote `db2`:
  `chmod +x promote.sh && sudo ./promote.sh 16`
- Re-sync/demote `db1` to follow `db2`:
  `chmod +x demote.sh && NEW_PRIMARY_IP=<DB2_IP> REPL_PASSWORD='<REPL_PASSWORD>' sudo ./demote.sh 16`
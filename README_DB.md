# Database Handoff (`db1` / `db2`)

## Deliverables Included
- `schema.sql` — Tables, constraints, indexes, roles (`shop_app`, `replicator`), and grants.
- `replication_setup.md` — Streaming replication configuration and `pg_basebackup` steps.
- `promote.sh` — Promotes standby (`db2`) to primary (`chmod +x promote.sh`).
- `demote.sh` — Rewinds/re-syncs returning node (`db1`) to follow current primary (`chmod +x demote.sh`).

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
# PostgreSQL Streaming Replication Setup (`db1` Primary -> `db2` Standby)

Replace placeholders before running:
- `<DB1_IP>` : IP of `db1` (e.g. `10.0.0.31`)
- `<DB2_IP>` : IP of `db2` (e.g. `10.0.0.32`)
- `<LAN_SUBNET>` : Subnet of your Proxmox bridge `vmbr0` in CIDR form (e.g. `10.0.0.0/24`)
- `<PG_VER>` : `15` or `16` (check with `psql -V`)

## 1. Configure `postgresql.conf` on BOTH `db1` and `db2`
Edit `/etc/postgresql/<PG_VER>/main/postgresql.conf` (or drop a snippet in `/etc/postgresql/<PG_VER>/main/conf.d/ha.conf` and include it if needed):

```ini
listen_addresses = '*'
wal_level = replica
max_wal_senders = 5
max_replication_slots = 5
wal_log_hints = on
hot_standby = on
max_slot_wal_keep_size = 2GB
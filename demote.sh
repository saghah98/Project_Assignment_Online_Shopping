#!/usr/bin/env bash
set -euo pipefail

# demote.sh - Rewind/re-sync returning old primary (db1) to follow current primary (db2).
# Usage:
#   NEW_PRIMARY_IP=10.0.0.32 REPL_PASSWORD='secret' sudo ./demote.sh [PG_VERSION]

PG_VER="${1:-16}"
PG_BIN="/usr/lib/postgresql/${PG_VER}/bin"
PG_DATA="/var/lib/postgresql/${PG_VER}/main"
PRIMARY_HOST="${NEW_PRIMARY_IP:?Set NEW_PRIMARY_IP (current primary IP, e.g. db2)}"
PRIMARY_PORT="${NEW_PRIMARY_PORT:-5432}"
REPL_USER="${REPL_USER:-replicator}"
REPL_PASS="${REPL_PASSWORD:?Set REPL_PASSWORD}"
SLOT_NAME="${REPL_SLOT:-replica_slot}"

echo "Stopping local PostgreSQL ${PG_VER} service to fence/prepare failback..."
systemctl stop postgresql || true

# Ensure data directory has wal_log_hints enabled for pg_rewind
if sudo -u postgres "$PG_BIN/pg_rewind" \
  --target-pgdata="$PG_DATA" \
  --source-server="host=${PRIMARY_HOST} port=${PRIMARY_PORT} user=${REPL_USER} password=${REPL_PASS} dbname=postgres" \
  --dry-run >/dev/null 2>&1; then
  echo "Running pg_rewind from ${PRIMARY_HOST}..."
  PGPASSWORD="$REPL_PASS" sudo -u postgres "$PG_BIN/pg_rewind" \
    --target-pgdata="$PG_DATA" \
    --source-server="host=${PRIMARY_HOST} port=${PRIMARY_PORT} user=${REPL_USER} password=${REPL_PASS} dbname=postgres"
else
  echo "pg_rewind not applicable/possible; performing clean pg_basebackup from ${PRIMARY_HOST}..."
  sudo -u postgres rm -rf "${PG_DATA:?}/"*
  PGPASSWORD="$REPL_PASS" sudo -u postgres "$PG_BIN/pg_basebackup" \
    -h "$PRIMARY_HOST" \
    -p "$PRIMARY_PORT" \
    -U "$REPL_USER" \
    -D "$PG_DATA" \
    -Fp -Xs -R \
    -S "$SLOT_NAME"
fi

# Ensure standby signal and primary_conninfo are set
sudo -u postgres touch "${PG_DATA}/standby.signal"
cat <<EOF | sudo -u postgres tee "${PG_DATA}/postgresql.auto.conf" >/dev/null
primary_conninfo = 'host=${PRIMARY_HOST} port=${PRIMARY_PORT} user=${REPL_USER} password=${REPL_PASS} application_name=$(hostname)'
primary_slot_name = '${SLOT_NAME}'
EOF

echo "Starting PostgreSQL ${PG_VER} as hot standby..."
systemctl start postgresql

for _ in $(seq 1 30); do
  REC="$(sudo -u postgres "$PG_BIN/psql" -tAc "SELECT pg_is_in_recovery();" 2>/dev/null || true)"
  if [ "$REC" = "t" ]; then
    echo "SUCCESS: $(hostname) is running as STANDBY following ${PRIMARY_HOST}."
    exit 0
  fi
  sleep 1
done

echo "ERROR: Node did not enter standby mode in time." >&2
exit 1
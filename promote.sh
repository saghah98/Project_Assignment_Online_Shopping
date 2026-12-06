#!/usr/bin/env bash
set -euo pipefail

# promote.sh - Promote db2 standby to primary when db1 is down.
# Usage: sudo ./promote.sh [PG_VERSION]

PG_VER="${1:-16}"
PG_BIN="/usr/lib/postgresql/${PG_VER}/bin"
PG_DATA="/var/lib/postgresql/${PG_VER}/main"

if [ ! -d "$PG_DATA" ]; then
  echo "ERROR: Data directory not found: $PG_DATA" >&2
  exit 1
fi

IN_RECOVERY="$(sudo -u postgres "$PG_BIN/psql" -tAc "SELECT pg_is_in_recovery();")"
if [ "$IN_RECOVERY" = "f" ]; then
  echo "INFO: This node is already primary (pg_is_in_recovery = f)."
  exit 0
fi

echo "Promoting PostgreSQL ${PG_VER} on $(hostname)..."
sudo -u postgres "$PG_BIN/pg_ctl" promote -D "$PG_DATA"

# Wait up to 30 seconds for promotion to complete
for _ in $(seq 1 30); do
  STATUS="$(sudo -u postgres "$PG_BIN/psql" -tAc "SELECT pg_is_in_recovery();" 2>/dev/null || true)"
  if [ "$STATUS" = "f" ]; then
    echo "SUCCESS: $(hostname) is now PRIMARY (read/write enabled)."
    echo "REMINDER: Ensure old primary is fenced and update db-primary.shop.lan -> $(hostname -I | awk '{print $1}')."
    exit 0
  fi
  sleep 1
done

echo "ERROR: Timed out waiting for promotion to complete." >&2
exit 1
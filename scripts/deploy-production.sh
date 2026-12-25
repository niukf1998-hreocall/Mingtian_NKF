#!/usr/bin/env bash
set -euo pipefail

archive=${1:?Usage: deploy-production.sh INCOMING_JAR LIVE_JAR SYSTEMD_UNIT HEALTH_URL}
live=${2:?Live JAR path is required}
unit=${3:?systemd service is required}
health=${4:?Health URL is required}
[[ -s "$archive" && -f "$live" && "$archive" != "$live" ]]
[[ "$unit" =~ ^[a-zA-Z0-9_.@-]+\.service$ ]]

exec 9>"$live.deploy.lock"
flock -n 9
staged=$(mktemp -- "${live}.incoming.XXXXXX")
previous=$(mktemp -- "${live}.previous.XXXXXX")
trap 'rm -f -- "$staged" "$previous"' EXIT

cp -p -- "$live" "$previous"
cp -- "$archive" "$staged"
chmod --reference="$live" -- "$staged"
mv -f -- "$staged" "$live"

wait_for_health() {
  local attempt
  for attempt in {1..20}; do
    if systemctl is-active --quiet "$unit" && curl -fsS --max-time 3 -o /dev/null -- "$health"; then
      return 0
    fi
    sleep 2
  done
  return 1
}

if sudo -n systemctl restart "$unit" && wait_for_health; then
  echo "Deployment healthy."
  exit 0
fi

echo "Deployment failed. Restoring previous JAR." >&2
mv -f -- "$previous" "$live"
if ! sudo -n systemctl restart "$unit" || ! wait_for_health; then
  echo "Previous JAR restored, but service health could not be confirmed." >&2
fi
exit 1

#!/bin/sh
# Run as root from an unpacked release on the existing Snubbed machine.
set -eu
release=$(pwd -P)
base=/opt/snubbed
test "$(dirname "$release")" = "$base/releases"
basename "$release" | grep -Eq '^[0-9]{8}-[0-9]{2,6}$'
exec 9>/run/snubbed-deploy.lock
flock -n 9
for env in telemetry service backup export; do test -s "/etc/snubbed/$env.env"; done
test -d dist/client/assets
runuser -u snubbed -- env SNUBBED_DB=:memory: NODE_ENV=production node deploy/preflight.mjs
previous=$(readlink -f "$base/current")
install -d -m 755 "$base/static/assets"
install -d -o www-data -g www-data /var/cache/snubbed
for d in "$previous" "$release"; do
  cp -a --update=none "$d/dist/client/assets/." "$base/static/assets/"
done
nginx_config=/etc/nginx/sites-available/snubbed
units=/etc/systemd/system
candidate=/run/systemd/system/snubbed-candidate.service
test ! -e "$candidate"
save=$(mktemp -d)
cp -a "$nginx_config" "$save/nginx"
for file in deploy/*.timer deploy/*.service; do cp -a "$units/${file##*/}" "$save/"; done

point_to() {
  ln -sfn "$1" "$base/next" || return 1
  mv -Tf "$base/next" "$base/current"
}
ready() {
  test "$(curl --retry 6 --retry-connrefused --retry-delay 1 -fsS --max-time 5 "http://127.0.0.1:$1/healthz")" = 'Snubbed ready'
}
reload_proxy() {
  nginx -t || return 1
  # A successful reload signal alone does not mean existing workers have drained.
  workers=$(ps -C nginx -o pid=,args= | awk '/nginx: worker process/ {print $1}')
  test -n "$workers" || return 1
  systemctl reload nginx || return 1
  for pid in $workers; do
    tries=0
    while kill -0 "$pid" 2>/dev/null; do
      tries=$((tries + 1))
      test "$tries" -lt 200 || return 1
      sleep 0.1
    done
  done
  systemctl is-active --quiet nginx
}
stop_candidate() {
  if test -f "$candidate"; then
    systemctl stop snubbed-candidate.service || return 1
    systemctl reset-failed snubbed-candidate.service 2>/dev/null || true
    rm -f "$candidate" || return 1
    systemctl daemon-reload || return 1
  fi
}
discard_save() {
  rm -f "$save"/snubbed*.service "$save"/snubbed*.timer "$save/nginx" || return 1
  rmdir "$save"
}
route_candidate() {
  sed -e "s|$base/current/|$release/|g" -e 's/127\.0\.0\.1:3000/127.0.0.1:3002/g' deploy/snubbed.nginx > "$nginx_config" || return 1
  proxy=1
  reload_proxy
}
switched=0
proxy=0
rollback() {
  trap - EXIT
  echo "Restoring previous release. Configuration saved at $save until rollback succeeds." >&2
  set +e
  failed=0
  primary=1
  if test "$proxy" = 2; then route_candidate || failed=1; fi
  cp -a "$save"/snubbed*.service "$save"/snubbed*.timer "$units/" || failed=1
  systemctl daemon-reload || failed=1
  if test "$switched" = 1; then
    point_to "$previous" && systemctl restart snubbed.service && ready 3000 || primary=0
  fi
  # Resume both jobs even if a service or proxy cannot be restored.
  systemctl start snubbed-export.timer || failed=1
  systemctl start snubbed-backup.timer || failed=1
  if test "$primary" = 1 && cp -a "$save/nginx" "$nginx_config" && { test "$proxy" = 0 || reload_proxy; }; then
    stop_candidate || failed=1
  else
    # The proxy may still need this process. Retain the rescue files too.
    echo "Rollback incomplete. Check both ports before stopping snubbed-candidate.service." >&2
    failed=1
  fi
  if test "$failed" = 0; then discard_save; fi
  exit 1
}
trap rollback EXIT
sed -e "s|^WorkingDirectory=.*|WorkingDirectory=$release|" -e 's/^Environment=/Environment=PORT=3002 /' deploy/snubbed.service > "$candidate"
systemctl daemon-reload
systemctl start snubbed-candidate.service
ready 3002
runuser -u snubbed -- node deploy/preflight.mjs 3002

# Serve the warmed candidate through the entire restart of the permanent unit.
route_candidate
runuser -u snubbed -- node deploy/preflight.mjs 80
systemctl stop snubbed-export.timer snubbed-backup.timer
install -m 644 deploy/*.service deploy/*.timer "$units/"
systemctl daemon-reload
switched=1
point_to "$release"
systemctl restart snubbed.service
ready 3000
runuser -u snubbed -- node deploy/preflight.mjs 3000
install -m 644 deploy/snubbed.nginx "$nginx_config"
proxy=2
reload_proxy
runuser -u snubbed -- node deploy/preflight.mjs 80
systemctl enable --now snubbed.service snubbed-export.timer snubbed-backup.timer
trap - EXIT
stop_candidate
discard_save
node deploy/prune.mjs "$release" "$previous"

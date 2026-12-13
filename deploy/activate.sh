#!/bin/sh
# Run as root from an unpacked release on the existing Snubbed machine.
set -eu
release=$(pwd -P)
base=/opt/snubbed
case "$release" in
  /opt/snubbed/releases/*) ;;
  *) echo 'Expected a Snubbed release directory' >&2; exit 1 ;;
esac
for env in telemetry service backup export; do test -s "/etc/snubbed/$env.env"; done
test -d dist/client/assets
runuser -u snubbed -- env SNUBBED_DB=:memory: NODE_ENV=production node deploy/preflight.mjs
previous=$(readlink -f "$base/current")
install -d -m 755 "$base/static/assets"
install -d -o www-data -g www-data /var/cache/snubbed
for d in "$previous" "$release"; do
  cp -an "$d/dist/client/assets/." "$base/static/assets/"
done
save=$(mktemp -d)
nginx_config=/etc/nginx/sites-available/snubbed
units=/etc/systemd/system
cp -a "$nginx_config" "$save/nginx"
for file in deploy/*.timer deploy/*.service; do cp -a "$units/${file##*/}" "$save/"; done
activate() {
  ln -sfn "$1" "$base/next"
  mv -Tf "$base/next" "$base/current"
  systemctl restart snubbed.service
}
rollback() {
  trap - EXIT
  set +e
  echo 'Restoring previous release and configuration' >&2
  cp -a "$save"/snubbed*.service "$save"/snubbed*.timer "$units/"
  cp -a "$save/nginx" "$nginx_config"
  systemctl daemon-reload
  activate "$previous"
  nginx -t && systemctl reload nginx
  systemctl start snubbed-export.timer snubbed-backup.timer
  exit 1
}
trap rollback EXIT
systemctl stop snubbed-export.timer snubbed-backup.timer
install -m 644 deploy/*.service deploy/*.timer "$units/"
install -m 644 deploy/snubbed.nginx "$nginx_config"
nginx -t
systemctl daemon-reload
activate "$release"
for path in healthz play/2026-12-01 og/home.jpg; do
  curl --retry 5 --retry-connrefused --retry-delay 1 -fsS --max-time 8 "http://127.0.0.1:3000/$path" -o /dev/null
done
systemctl reload nginx
systemctl enable --now snubbed.service snubbed-export.timer snubbed-backup.timer
trap - EXIT
rm -f "$save"/snubbed*.service "$save"/snubbed*.timer "$save/nginx"
rmdir "$save"
node deploy/prune.mjs "$release" "$previous"

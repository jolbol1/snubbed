#!/bin/sh
# Run as root from an unpacked release on the Snubbed machine.
set -eu
release=$(pwd -P)
case "$release" in
  /opt/snubbed/releases/*) ;;
  *) echo 'Expected a Snubbed release directory' >&2; exit 1 ;;
esac
test -s /etc/snubbed/telemetry.env
test -d dist/client/assets
runuser -u snubbed -- node -e 'import("./dist/server/server.js").then(m => { if (!m.default.fetch) process.exit(1) })'

install -m 644 deploy/*.service deploy/*.timer /etc/systemd/system/
install -m 644 deploy/snubbed.nginx /etc/nginx/sites-available/snubbed
ln -sfn /etc/nginx/sites-available/snubbed /etc/nginx/sites-enabled/default
nginx -t
systemctl daemon-reload
systemctl enable snubbed.service snubbed-export.timer snubbed-backup.timer
previous=$(readlink -f /opt/snubbed/current || true)
activate() {
  ln -sfn "$1" /opt/snubbed/next
  mv -Tf /opt/snubbed/next /opt/snubbed/current
  systemctl restart snubbed.service
}
activate "$release"
if ! curl --retry 5 --retry-connrefused --retry-delay 1 -fs http://127.0.0.1:3000/ -o /dev/null; then
  echo 'Service failed its health check' >&2
  if test -d "$previous/dist/server"; then activate "$previous"; fi
  exit 1
fi
systemctl reload nginx
systemctl start snubbed-export.timer snubbed-backup.timer

# Running Snubbed on Better Stack

[Play Snubbed](https://snubbed.onbetterstack.com) · [Private gameplay dashboard](https://telemetry.betterstack.com/team/t641720/dashboards/1236911)

The Cloud Test team runs one AM1 in eu-central-1a. Better Stack handles the public hostname and edge HTTPS. Nginx serves only the built client files and proxies dynamic requests to Node on loopback. The game and exporter run under the snubbed system account. The SQLite database and service credentials live outside every release.

## Analytics

The dashboard defaults to the live channel. The check channel holds separate verification data. Allow a minute for ingestion. Each UTC day includes archive activity. A player is a visitor who makes an accepted move, including taking a hint. Selecting a winner is recorded once, when the envelope opens. Puzzle results use the puzzle date. The time picker includes full UTC days from the start date through the end time.

Unique counts estimate distinct browsers. A secure, HTTP-only first-party cookie lasts one year. Clearing cookies or using another device can count someone again. Global Privacy Control and Do Not Track requests bypass analytics. The game still saves the attempt. SQLite stores a hash of the browser identifier and its most recent visit and play dates separately from attempts.

Only aggregate counters go to the Snubbed gameplay source in Better Stack. They contain catalogue choices, puzzle dates, activity types and counts. The exporter never reads game sessions or browser IDs. The source keeps logs for three days and metrics for seven days. Local counters retain longer history. To see recent totals and answers over SSH, run the following command on the server.

```sh
sqlite3 -readonly /var/lib/snubbed/attempts.sqlite < /opt/snubbed/current/deploy/stats.sql
```

The exporter uploads changed totals every minute and refreshes visitor and player counts every 15 minutes. Failed sends stay pending. Each dashboard query takes the maximum of each daily counter before combining totals, so repeated exports are safe. Alerts or public dashboards are not enabled.

## Release

Build from the project root with the locked schedule and generated data present. Use the direct hostname for SSH. These commands assume the existing dedicated Snubbed host with Node 22.13+, npm, SQLite, curl, Nginx, systemd, the snubbed service account and a root-only /etc/snubbed/telemetry.env containing BETTER_STACK_HOST and BETTER_STACK_TOKEN. Only the export service needs that file. Keep it off the workstation and out of Git.

```sh
set -eu
npm test
node_modules/.bin/tsc --noEmit
npm run build
host=root@snubbed-direct.onbetterstack.com
release=/opt/snubbed/releases/$(date -u +%Y%m%d-%H%M%S)
ssh "$host" "mkdir '$release'"
COPYFILE_DISABLE=1 tar -czf - dist/client dist/server deploy package.json package-lock.json |
  ssh "$host" "cd '$release' && tar -xzf -"
ssh "$host" "cd '$release' && npm ci --omit=dev --ignore-scripts --no-audit --no-fund && sh deploy/activate.sh"
node scripts/check-hosted.mjs
```

The hosted check uses Do Not Track and plays an archive puzzle. To revert code, run `sh deploy/activate.sh` from the previous release on the server. Keep the database in place. The production server never needs the raw data cache, a Git checkout or a development server.

## Recovery

The app writes to /var/lib/snubbed/attempts.sqlite in WAL mode. The backup timer takes a consistent SQLite backup at 02:10 UTC, checks it and rotates seven weekday slots under /var/lib/snubbed-backups. These copies share the VM disk. They can recover a bad edit, but losing the VM also loses the backups.

```sh
systemctl status snubbed.service
systemctl list-timers 'snubbed*'
journalctl -u snubbed-export.service -u snubbed-backup.service -n 30
systemctl start snubbed-backup.service
```

Before restoring, verify the chosen file with `PRAGMA integrity_check`, stop the app and both timers and wait for any running export or backup to finish. Preserve the existing SQLite file together with its WAL and shared memory sidecars in a separate recovery directory. Put the verified copy at the database path with owner snubbed and mode 0600. Restart the game and both timers and verify the latest saved results.

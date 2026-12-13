# Running Snubbed on Better Stack

[Play Snubbed](https://snubbed.onbetterstack.com) · [Private gameplay dashboard](https://telemetry.betterstack.com/team/t641720/dashboards/1236911)

[Service health dashboard](https://telemetry.betterstack.com/team/t641720/dashboards/1237031) · [Uptime monitor](https://incidents.betterstack.com/team/t641720/monitors/5412049) · [Backup heartbeat](https://incidents.betterstack.com/team/t641720/heartbeats/564037) · [Exporter heartbeat](https://incidents.betterstack.com/team/t641720/heartbeats/564038)

The Cloud Test team runs one AM1 in eu-central-1a. Better Stack handles the public hostname and edge HTTPS. Nginx serves only the built client files and proxies dynamic requests to Node on loopback. The game and exporter run under the snubbed system account. The SQLite database and service credentials live outside every release.

## Analytics

The dashboard defaults to the live channel. The check channel holds separate verification data. Allow a minute for ingestion. Each UTC day includes archive activity. A player is a visitor who makes an accepted move, including taking a hint. Selecting a winner is recorded once, when the envelope opens. Puzzle results use the puzzle date. The time picker includes full UTC days from the start date through the end time.

Unique counts estimate distinct browsers. The visit request sets a one-year, secure, HTTP-only first-party cookie. Only a request returning that cookie can increment unique visitors or players. Web Locks serialize initialization in supporting browsers. Turns never set the cookie. An unconfirmed browser can still contribute aggregate actions, including a first turn that arrives before cookie confirmation. Clearing cookies or using another device can count someone again. Global Privacy Control and Do Not Track requests bypass analytics. The game still saves the attempt. SQLite stores a hash of the browser identifier and its most recent visit and play dates separately from attempts.

Only aggregate counters go to the Snubbed gameplay source in Better Stack. They contain catalogue choices, puzzle dates, activity types and counts. The exporter never reads game sessions or browser IDs. The source keeps logs for three days and metrics for seven days. Local counters retain longer history. To see recent totals and answers over SSH, run the following command on the server.

```sh
sqlite3 -readonly /var/lib/snubbed/attempts.sqlite < /opt/snubbed/current/deploy/stats.sql
```

The exporter uploads changed totals every minute and refreshes visitor and player counts every 15 minutes. Each run takes one bounded snapshot. Failed or changed totals stay pending. The charts filter the UTC activity day separately from delivery time. Each dashboard query takes the maximum of each daily counter before combining totals, so repeated exports are safe. Both dashboards are private.

## Service health

The uptime monitor checks `/healthz` every three minutes. It expects a valid daily puzzle and a SQLite transaction. The export heartbeat expects a success every minute with five minutes of grace. The nightly backup heartbeat allows an hour of grace. The two chart alerts use five-minute intervals and one minute of confirmation. The initial thresholds are three server failures or five requests taking at least one second. Revisit these thresholds as traffic grows.

The Snubbed service source receives numeric summaries by operation and status class every ten seconds when active. Slow requests, failures, health checks and a ten percent sample of other requests also send OpenTelemetry spans. Start with the failed operation and its SQLite retries. Use the redacted Nginx failure log to investigate requests that never reached Node. Avoid collecting raw paths, queries, search text, answers, IDs, tokens or cookies.

Keep these files under `/etc/snubbed` on the host, root-owned with mode 0600. Store the service source host and token in `service.env` as `SNUBBED_OTEL_HOST` and `SNUBBED_OTEL_TOKEN`. Keep `EXPORT_HEARTBEAT` in `export.env` and `BACKUP_HEARTBEAT` in `backup.env`. Only the exporter reads the separate gameplay ingestion credentials.

## Release

Build from the project root with the locked schedule and generated data present. Use the direct hostname for SSH. These commands assume the existing dedicated Snubbed host with Node 22.22+, npm, SQLite, curl, Nginx, systemd, the snubbed service account and a root-only /etc/snubbed/telemetry.env containing BETTER_STACK_HOST and BETTER_STACK_TOKEN. Only the export service needs that file. Keep it off the workstation and out of Git.

```sh
set -eu
npm test
node_modules/.bin/tsc --noEmit
npm run build
npm run test:browser
npm run test:recovery
node scripts/check-seo.mjs
host=root@snubbed-direct.onbetterstack.com
release=/opt/snubbed/releases/$(date -u +%Y%m%d-%H%M%S)
ssh "$host" "mkdir '$release'"
COPYFILE_DISABLE=1 tar -czf - dist/client dist/server deploy package.json package-lock.json |
  ssh "$host" "cd '$release' && tar -xzf -"
ssh "$host" "cd '$release' && npm ci --omit=dev --ignore-scripts --no-audit --no-fund && sh deploy/activate.sh"
node scripts/check-seo.mjs --live
curl -fsS https://snubbed.onbetterstack.com/healthz
```

The recovery suite uses a temporary database and intercepts every request locally. Live SEO and health checks are read-only. The optional hosted gameplay script submits a real attempt even with Do Not Track.

Activation first tests a disposable database, public HTML and a real share card. Failed checks restore the deployment pointer, service units and proxy configuration. For a manual rollback to another compatible release, run `sh deploy/activate.sh` in that release on the server. The shared static directory retains recently published bundles for old tabs. Pruning always protects the active and previous releases. Keep the database in place. The production server never needs the raw data cache, a Git checkout or a development server.

## Recovery

The app writes to /var/lib/snubbed/attempts.sqlite in WAL mode. The backup timer takes a consistent SQLite backup at 02:10 UTC, checks it and rotates seven weekday slots under /var/lib/snubbed-backups. Better Stack also takes an independent daily VM snapshot. Check snapshot completion and available retention in Cloud. For a lost server, restore the snapshot into an isolated environment with timers and outgoing telemetry disabled. Check file ownership and SQLite integrity before promoting a replacement. Keep the original untouched until the restored game and counts are verified.

The nightly job expires browser hashes after 366 days of inactivity and server attempts after 400 days of inactivity. Local results and aggregate counters remain. A client ahead of the database can replay validated guesses, hints and the decision to leave without charging or counting those turns twice. If the recovered prefix conflicts, the player can restart just that date. After a restore compare aggregate counters with the dashboard, since previously delivered maxima can exceed an older restored total.

```sh
systemctl status snubbed.service
systemctl list-timers 'snubbed*'
journalctl -u snubbed-export.service -u snubbed-backup.service -n 30
systemctl start snubbed-backup.service
```

Before restoring, verify the chosen file with `PRAGMA integrity_check`, stop the app and both timers and wait for any running export or backup to finish. Preserve the existing SQLite file together with its WAL and shared memory sidecars in a separate recovery directory. Put the verified copy at the database path with owner snubbed and mode 0600. Restart the game and both timers and verify the latest saved results.

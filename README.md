# Snubbed

**[Play at snubbed.onbetterstack.com](https://snubbed.onbetterstack.com/)** · [Game archive](https://snubbed.onbetterstack.com/archive) · [Better Stack deployment and analytics](deploy/README.md)

Each day, name the nominees in one category from the Oscars, Golden Globes or Emmys, then pick the winner.

[![Play Snubbed. The 2013 Oscars Best Actor game on desktop shows five nominee clues, a scorecard and a sealed envelope.](docs/screenshots/desktop.png)](https://snubbed.onbetterstack.com/)

## How to play

- Name all the nominees for up to **600 points**. A hint reduces the points you can earn for that nominee.
- Pick the winner for **200 points**.
- You get 10 misses. Find everyone and earn **20 points** for each unused miss.

Open the envelope to see how you compare with other finishes on the same puzzle. Ties share a place. A popular wrong guess appears only if it came up at least three times. Shared results stay spoiler-free.

### On mobile

<p align="center">
  <a href="docs/screenshots/mobile.png"><img src="docs/screenshots/mobile.png" width="32%" alt="Golden Globes Best Drama Series game with clues for five nominees"></a>
  <a href="docs/screenshots/hints.png"><img src="docs/screenshots/hints.png" width="32%" alt="Emmys hint menu showing the points each hint costs"></a>
  <a href="docs/screenshots/archive.png"><img src="docs/screenshots/archive.png" width="32%" alt="Game archive with past categories and a Play link for each day"></a>
</p>

## Run it

For development and tests use Node 22.22.2+, 24.15+ or 26+. The deployed service supports Node 22.22+ with built-in SQLite.

```bash
npm install
npm run data
npm run dev
```

Then open http://localhost:3000.

For local score comparisons, run `SNUBBED_ANALYTICS=1 npm run dev` and play the same puzzle in separate browser profiles. Counts stay in local SQLite. The ranking appears once there are five other eligible scores.

## The data

The nominees are generated locally in `src/data`. The builder combines three sources.

- [DLu/oscar_data](https://github.com/DLu/oscar_data) for the Oscars
- [Wikipedia](https://en.wikipedia.org) for the Golden Globes and Emmys
- [Wikidata](https://www.wikidata.org) for hints

The first run takes about 20 minutes, because Wikipedia and Wikidata limit how fast you can ask. Responses are saved in `scripts/.cache`, so later runs are quick, and a run that stops picks up where it left off. To pick up a new ceremony, delete that folder and run it again.

The tracked `scripts/schedule.lock.json` records the release order and a fingerprint of the ordered nominee IDs for each puzzle. Keep this file in version control. Fresh installs recreate the schedule from it. Existing installs also check the local `src/data/schedule.json` before writing. A missing ballot, a changed row order or a conflicting local schedule halts the build. Keep both files when investigating a mismatch. Review and commit any new lock entries when adding ceremonies.

The builder writes the runtime catalogue as one atomic file after validating the schedule. Only `src/server/puzzles.server.ts` imports generated data. Before the envelope opens, the browser receives public clues, purchased hints and the results of guesses.

## Saved games

A random token per game ties the browser to an anonymous server attempt. Guesses, hints and the final pick are recorded in SQLite. The default database is `.snubbed.local/attempts.sqlite`. For a hosted instance, set `SNUBBED_DB` to an absolute path on persistent local storage outside the web root. Back it up and keep every process serving the app on the same database. Independent machines with separate disks cannot coordinate attempts.

The browser keeps the attempt token, progress and statistics in local storage. Existing unfinished games replay their previous guesses and hints through the server on the next move. Clearing site data loses access to these anonymous attempts.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the game locally |
| `npm run data` | Build the nominee data |
| `npm test` | Run the tests (needs the data) |
| `npm run test:browser` | Run isolated Chromium checks after `npx playwright install chromium` |
| `npm run build` | Build for production (needs the data) |
| `node scripts/check-seo.mjs` | Check the production build’s search metadata, icons, sitemap and social cards. Add `--live` to check the deployed site |
| `node scripts/icons.mjs` | Regenerate the PNG and ICO favicon fallbacks from the shooting-star SVG |

Built with [TanStack Start](https://tanstack.com/start) and [ui-sdk](https://ui-sdk.dev).

## Sharing and search

Every result links to its dated game, so the challenge stays the same after midnight. The server renders 1200 × 630 JPEG cards at `/og/home.jpg`, `/og/archive.jpg` and `/og/YYYY-MM-DD.jpg`. Dated cards use only public puzzle information. The sitemap expands each day at midnight UTC. Change the production origin in `src/seo.ts`, the sitemap reference in `public/robots.txt` and the host configuration and tests together if the domain moves.

The hosting badge uses the official [Better Stack wordmark](https://betterstack.com/docs/brand/). The game and its sharing images use Newsreader and DM Sans, distributed under the SIL Open Font License.

## Photo credits

Trophies were cut out from these photos:

- Oscar: [Waltramp](https://commons.wikimedia.org/wiki/File:Honorary_Academy_Award.JPG), public domain
- Golden Globe: [Mavelus](https://commons.wikimedia.org/wiki/File:Golden_Globe.jpg), [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The cut-out, `src/assets/globe.webp`, is under the same licence.
- Emmy: [NASA/Bill Ingalls](https://commons.wikimedia.org/wiki/File:NASA_Television_2009_Philo_T._Farnsworth_Primetime_Emmy_Award.jpg), [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/)

Show names, logos and statuettes belong to their owners. This is a fan project, not connected to the Academy, the Golden Globes or the Television Academy.

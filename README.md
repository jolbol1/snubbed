# Snubbed

A daily awards game. You get a category from the Oscars, Golden Globes or Emmys, like Best Actor 2013. Name everyone who was nominated, then pick who won.

- Finding every nominee is worth 600 points. Hints cost some of that nominee's points.
- Picking the winner is worth 200.
- You get 10 misses. Find everyone and each unused miss is worth 20.

## Run it

You need Node 22 or newer.

```bash
npm install
npm run data
npm run dev
```

Then open http://localhost:3000.

## The data

The nominees aren't in this repo. `npm run data` builds them into `src/data`, from:

- [DLu/oscar_data](https://github.com/DLu/oscar_data) for the Oscars
- [Wikipedia](https://en.wikipedia.org) for the Golden Globes and Emmys
- [Wikidata](https://www.wikidata.org) for hints

The first run takes about 20 minutes, because Wikipedia and Wikidata limit how fast you can ask. Responses are saved in `scripts/.cache`, so later runs are quick, and a run that stops picks up where it left off. To pick up a new ceremony, delete that folder and run it again.

If you host the game, keep `src/data/schedule.json`. It holds the order puzzles are played in, and without it the order can change. If a puzzle in it can't be built any more, `npm run data` stops and saves nothing.

Answers stay on the server. `src/server/puzzles.server.ts` is the only file that reads `src/data`.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the game locally |
| `npm run data` | Build the nominee data |
| `npm test` | Run the tests (needs the data) |
| `npm run build` | Build for production (needs the data) |

Built with [TanStack Start](https://tanstack.com/start) and [ui-sdk](https://ui-sdk.dev).

## Photo credits

Trophies were cut out from these photos:

- Oscar: [Waltramp](https://commons.wikimedia.org/wiki/File:Honorary_Academy_Award.JPG), public domain
- Golden Globe: [Mavelus](https://commons.wikimedia.org/wiki/File:Golden_Globe.jpg), [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The cut-out, `src/assets/globe.webp`, is under the same licence.
- Emmy: [NASA/Bill Ingalls](https://commons.wikimedia.org/wiki/File:NASA_Television_2009_Philo_T._Farnsworth_Primetime_Emmy_Award.jpg), [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/)

Show names, logos and statuettes belong to their owners. This is a fan project, not connected to the Academy, the Golden Globes or the Television Academy.

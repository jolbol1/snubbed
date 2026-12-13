# Snubbed

A daily game: name every nominee in an awards category, then call the winner.

## ui-sdk

Before using ui-sdk, follow the ui-sdk skill if it's installed, and read `node_modules/@ui-sdk/react/docs/llms.txt`. To build a new component, also search `node_modules/@ui-sdk/react/docs/core.md` by heading, and read `rendering.md` next to it.

## Data

`src/data` isn't in the repo. `npm run data` builds it from the DLu/oscar_data dataset, Wikipedia and Wikidata. Responses are cached in `scripts/.cache`; delete it to refetch after a new ceremony. Play order in `schedule.json` is kept and new puzzles are appended, so don't delete it once the game is live. If a scheduled puzzle is missing from a new build, the script stops without saving anything.

Answers must never reach the browser early: only import `src/data` from `src/server/puzzles.server.ts`.

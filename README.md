# Supreme Avalon

Online Avalon (The Resistance) for 5–10 players, one phone each. The host creates a room and the others join by
scanning its QR code or typing the 4-letter code.

Roles: Merlin, Percival, Loyal Servants / Morgana, Mordred, Oberon, Minion, with a fixed set per player count
(`src/shared/rules.ts`). Lady of the Lake and time limits (Off / Fast / Normal / Relaxed) are set in the lobby.
When time runs out, missing votes count as Approve, missing quest cards as Success, and a slow King's team or
Lady of the Lake target is picked at random. Card art credits: `CREDITS.md`.

## Run locally

```sh
npm install
npm run dev        # server on :3000, client on :5173 (open http://<your-LAN-ip>:5173 on phones)
npm test           # rules engine tests
npm run typecheck
```

Production: `npm run build && npm start` serves the app and the socket server on `$PORT` (default 3000).

## Deploy (Render, free tier)

Push the repo to GitHub, then in Render choose **New → Blueprint** and pick the repo; `render.yaml` sets it up.
Free instances sleep when idle, so the first visit after a while takes about 30 s, and a restart ends running games.

## Layout

- `src/shared/` rules and engine (pure, no I/O) plus the client/server message types.
- `src/server/` Express + Socket.IO; rooms live in memory; each player only receives their own view.
- `src/client/` React (Vite) mobile UI.

See `FEATURES-TODO.md` for what is not built yet.

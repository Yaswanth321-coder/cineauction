# CineAuction UI replacement (frontend prototype)

This package contains:
- `App.jsx` — complete multi-screen React interface: Home, Player Lobby, Create Room, Waiting Room, Live Auction, How it Works, About.
- `game.css` — responsive dark cinema theme with burgundy, warm gold, poster-style artwork and mobile layouts.

## Install
1. Back up your current `client/src/App.jsx` and `client/src/game.css`.
2. Copy these two files into `client/src/` (replace the existing files).
3. Start your existing project with `npm run dev`.

## Important integration note
This is a self-contained frontend prototype. Buttons, room creation/joining, ready state, mock player management, bidding increments and screen navigation work locally in the browser. It does **not** connect to your existing server, authentication, Socket.IO, database, real player sessions, or persistent auction timer. Those integrations require your original `server/src/index.js`, `server/src/database.js`, and current app source so the existing API contracts can be preserved and wired in safely.

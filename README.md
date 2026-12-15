# CineBid

CineBid is a movie auction game prototype. The existing Blood Tracker project at the workspace root is preserved; CineBid lives in `cinebid/`.

## Current structure

```text
cinebid/
├── client/                 # React + Vite + Tailwind + Router + Socket.IO client
│   ├── src/App.jsx          # Landing page, room setup, movie pool, lobby and live auction
│   ├── src/main.jsx         # React entry and router
│   ├── src/styles.css       # Responsive dark cinema design
│   └── vite.config.js       # React and Tailwind Vite plugins
├── server/                 # Express API, Socket.IO and SQLite storage
│   ├── src/database.js      # SQLite rooms, players, movies, bids and collections
│   ├── src/movieCatalog.js  # Loads film candidates by selected cinema category and years
│   ├── src/omdbCatalog.js   # Enriches candidates with OMDb movie details and posters
│   ├── src/index.js         # Room API, real-time bidding and server auction timer
│   └── .env.example         # Server configuration template
└── package.json             # Runs client and server together
```

## Requirements

- Node.js 22.13+ (uses the built-in `node:sqlite` module)
- OMDb API key is optional; without it the app uses its open Wikidata fallback

## Install and run

```sh
cd cinebid
npm install
npm install --prefix client
npm install --prefix server
Copy-Item server/.env.example server/.env
npm run dev
```

Add `OMDB_API_KEY` to `server/.env` to use OMDb for movie titles, details, ratings, and posters. The room category and year filters still use Wikidata to discover candidate films because OMDb does not provide original-language discovery filters. Without an OMDb key, CineBid falls back to Wikidata details and its available Wikipedia/Wikimedia images. Keep API keys on the server and out of `VITE_` variables.

The client is served at `http://localhost:5173`; the API and Socket.IO server use `http://localhost:3001`. Check the API with `GET /api/health`.

SQLite is created automatically in `server/data/cinebid.sqlite`. You can override its path with `CINEBID_DB_PATH`.

The app uses browser guest names for local playtesting. Do not deploy this guest identity model as production authentication. For other devices on the same Wi-Fi, point `VITE_API_URL` and `VITE_SOCKET_URL` at the host computer’s LAN address (port 3001); the server allows localhost and private LAN origins on port 5173.

## Implemented so far

The app supports guest entry, room creation, room-code joining, multi-category cinema settings, editable budgets, and a live Socket.IO waiting room. Hollywood, Bollywood, Tollywood, Kollywood, Mollywood, and Sandalwood map to English, Hindi, Telugu, Tamil, Malayalam, and Kannada discovery respectively; Japanese, Korean, and French cinema categories are also available. When a room is created, CineBid discovers films for the selected categories and years, then enriches those candidates with OMDb details and posters when `OMDB_API_KEY` is configured. The host does not enter movie titles. An auction can start when every player is ready and the pool has at least one movie per collection slot. Bids, passes, budget reserves, server-side timers, unsold lots, and player collections are stored in SQLite and broadcast live.

OMDb results provide the displayed movie details, IMDb IDs, and poster URLs when configured. CineBid credits OMDb and links posters to the corresponding IMDb title page; OMDb data is subject to its CC BY-NC 4.0 license. IMDb ratings and vote counts can also be looked up by IMDb title ID through the configurable `IMDB_RATINGS_API_URL` provider (the default is Agregarr's no-key ratings endpoint), filling in OMDb misses. CineBid stores each film's rating when the room is created and snapshots that score when the film is sold. The final leaderboard sums the purchased films' IMDb ratings and applies the specified tie-breakers: lower spend, then highest single-film rating. If any collected film has no IMDb rating, the game shows the available scores but does not announce a winner.

When a movie enters the auction, CineBid searches Deezer for soundtrack previews using that movie's title and release year. Players can select a result, listen to its Deezer preview, or open the track page. Each device must enable auto-play or press play; browser autoplay policies can block playback until the user interacts. Previews are fetched when the auction changes and are not stored. Deezer's developer terms restrict this use to personal, non-commercial applications and private listening; approval is required before public or commercial use.

The default ratings endpoint uses IMDb's official non-commercial dataset. IMDb permits limited personal, non-commercial use, requires attribution, and prohibits republishing the data as a general movie database. For commercial use or public deployment, obtain an appropriate license/provider first. IMDb attribution appears in CineBid's About & Credits page. TMDB remains an optional catalog source and has separate attribution and usage terms. Production authentication and deployment remain future work.

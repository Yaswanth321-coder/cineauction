import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'

const here = dirname(fileURLToPath(import.meta.url))
const dbPath = process.env.CINEBID_DB_PATH || join(here, '..', 'data', 'cinebid.sqlite')
mkdirSync(dirname(dbPath), { recursive: true })
export const db = new DatabaseSync(dbPath)
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS rooms (
    id TEXT PRIMARY KEY,
    room_code TEXT NOT NULL UNIQUE,
    room_name TEXT NOT NULL,
    admin_player_id TEXT NOT NULL,
    language TEXT NOT NULL,
    year_from INTEGER NOT NULL,
    year_to INTEGER NOT NULL,
    starting_budget INTEGER NOT NULL,
    starting_bid INTEGER NOT NULL DEFAULT 3000000,
    movies_per_player INTEGER NOT NULL CHECK (movies_per_player IN (5, 10)),
    auction_timer INTEGER NOT NULL CHECK (auction_timer IN (5, 10)),
    min_bid_increment INTEGER NOT NULL,
    max_players INTEGER NOT NULL CHECK (max_players BETWEEN 2 AND 8),
    visibility TEXT NOT NULL CHECK (visibility IN ('PRIVATE', 'PUBLIC')),
    status TEXT NOT NULL DEFAULT 'LOBBY',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS room_players (
    room_code TEXT NOT NULL REFERENCES rooms(room_code) ON DELETE CASCADE,
    player_id TEXT NOT NULL,
    username TEXT NOT NULL,
    ready INTEGER NOT NULL DEFAULT 0,
    remaining_budget INTEGER NOT NULL DEFAULT 0,
    joined_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (room_code, player_id)
  );
  CREATE TABLE IF NOT EXISTS room_movies (
    id TEXT PRIMARY KEY,
    room_code TEXT NOT NULL REFERENCES rooms(room_code) ON DELETE CASCADE,
    tmdb_id INTEGER,
    catalog_source TEXT NOT NULL DEFAULT 'TMDB',
    catalog_source_id TEXT,
    imdb_id TEXT,
    poster_credit_url TEXT,
    image_checked_at INTEGER,
    title TEXT NOT NULL,
    release_year INTEGER NOT NULL,
    language TEXT NOT NULL,
    overview TEXT NOT NULL DEFAULT '',
    genres TEXT NOT NULL DEFAULT '',
    poster_url TEXT,
    imdb_rating REAL,
    imdb_vote_count INTEGER,
    imdb_rating_checked_at INTEGER,
    status TEXT NOT NULL DEFAULT 'AVAILABLE',
    added_at INTEGER NOT NULL DEFAULT (unixepoch()),
    auction_count INTEGER NOT NULL DEFAULT 0,
    UNIQUE(room_code, title, release_year)
  );
  CREATE TABLE IF NOT EXISTS auctions (
    id TEXT PRIMARY KEY,
    room_code TEXT NOT NULL REFERENCES rooms(room_code) ON DELETE CASCADE,
    room_movie_id TEXT NOT NULL REFERENCES room_movies(id),
    highest_bid INTEGER NOT NULL,
    highest_bidder_id TEXT,
    started_at INTEGER NOT NULL,
    ends_at INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'ACTIVE'
  );
  CREATE UNIQUE INDEX IF NOT EXISTS one_active_auction_per_room ON auctions(room_code) WHERE status = 'ACTIVE';
  CREATE TABLE IF NOT EXISTS auction_passes (
    auction_id TEXT NOT NULL REFERENCES auctions(id) ON DELETE CASCADE,
    player_id TEXT NOT NULL,
    PRIMARY KEY(auction_id, player_id)
  );
  CREATE TABLE IF NOT EXISTS auction_bids (
    id TEXT PRIMARY KEY,
    auction_id TEXT NOT NULL REFERENCES auctions(id) ON DELETE CASCADE,
    player_id TEXT NOT NULL,
    amount INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS player_collections (
    id TEXT PRIMARY KEY,
    room_code TEXT NOT NULL REFERENCES rooms(room_code) ON DELETE CASCADE,
    player_id TEXT NOT NULL,
    room_movie_id TEXT NOT NULL REFERENCES room_movies(id),
    purchase_price INTEGER NOT NULL,
    rating_snapshot REAL,
    acquired_at INTEGER NOT NULL,
    UNIQUE(room_code, player_id, room_movie_id)
  );
  CREATE INDEX IF NOT EXISTS room_players_by_room ON room_players(room_code, joined_at);
`)

const roomColumns = db.prepare('PRAGMA table_info(rooms)').all()
if (!roomColumns.some(column => column.name === 'starting_bid')) {
  db.exec('ALTER TABLE rooms ADD COLUMN starting_bid INTEGER NOT NULL DEFAULT 3000000')
}
const playerColumns = db.prepare('PRAGMA table_info(room_players)').all()
if (!playerColumns.some(column => column.name === 'remaining_budget')) {
  db.exec('ALTER TABLE room_players ADD COLUMN remaining_budget INTEGER NOT NULL DEFAULT 0')
}
const movieColumns = db.prepare('PRAGMA table_info(room_movies)').all()
if (!movieColumns.some(column => column.name === 'tmdb_id')) {
  db.exec('ALTER TABLE room_movies ADD COLUMN tmdb_id INTEGER')
}
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS room_movies_by_tmdb_id ON room_movies(room_code, tmdb_id) WHERE tmdb_id IS NOT NULL')
const migratedMovieColumns = db.prepare('PRAGMA table_info(room_movies)').all()
if (!migratedMovieColumns.some(column => column.name === 'catalog_source')) {
  db.exec("ALTER TABLE room_movies ADD COLUMN catalog_source TEXT NOT NULL DEFAULT 'TMDB'")
}
if (!migratedMovieColumns.some(column => column.name === 'catalog_source_id')) {
  db.exec('ALTER TABLE room_movies ADD COLUMN catalog_source_id TEXT')
}
if (!migratedMovieColumns.some(column => column.name === 'imdb_id')) {
  db.exec('ALTER TABLE room_movies ADD COLUMN imdb_id TEXT')
}
if (!migratedMovieColumns.some(column => column.name === 'poster_credit_url')) {
  db.exec('ALTER TABLE room_movies ADD COLUMN poster_credit_url TEXT')
}
if (!migratedMovieColumns.some(column => column.name === 'image_checked_at')) {
  db.exec('ALTER TABLE room_movies ADD COLUMN image_checked_at INTEGER')
}
if (!migratedMovieColumns.some(column => column.name === 'imdb_rating_checked_at')) {
  db.exec('ALTER TABLE room_movies ADD COLUMN imdb_rating_checked_at INTEGER')
}
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS room_movies_by_catalog_source ON room_movies(room_code, catalog_source, catalog_source_id) WHERE catalog_source_id IS NOT NULL')
db.exec('UPDATE room_players SET remaining_budget = (SELECT starting_budget FROM rooms WHERE rooms.room_code = room_players.room_code) WHERE remaining_budget = 0')

function decodeLanguages(value) {
  try {
    const decoded = JSON.parse(value)
    if (Array.isArray(decoded)) return decoded
  } catch {}
  // Older rooms stored one language as plain text.
  return [value]
}

export function readRoom(roomCode) {
  const room = db.prepare('SELECT * FROM rooms WHERE room_code = ?').get(roomCode)
  if (!room) return null
  const players = db.prepare(`SELECT p.player_id AS playerId, p.username, p.ready, p.remaining_budget AS remainingBudget,
      p.joined_at AS joinedAt,
      (SELECT COUNT(*) FROM player_collections c WHERE c.room_code = p.room_code AND c.player_id = p.player_id) AS collectionCount,
      (SELECT COUNT(*) FROM player_collections c WHERE c.room_code = p.room_code AND c.player_id = p.player_id AND c.rating_snapshot IS NOT NULL) AS ratedMovieCount,
      (SELECT COALESCE(ROUND(SUM(c.rating_snapshot), 1), 0) FROM player_collections c WHERE c.room_code = p.room_code AND c.player_id = p.player_id) AS totalRating,
      (SELECT COALESCE(SUM(c.purchase_price), 0) FROM player_collections c WHERE c.room_code = p.room_code AND c.player_id = p.player_id) AS totalSpent,
      (SELECT COALESCE(MAX(c.rating_snapshot), 0) FROM player_collections c WHERE c.room_code = p.room_code AND c.player_id = p.player_id) AS highestMovieRating
    FROM room_players p WHERE p.room_code = ? ORDER BY p.joined_at`).all(roomCode).map(player => ({ ...player, ready: Boolean(player.ready) }))
  const movies = db.prepare(`SELECT id, tmdb_id AS tmdbId, catalog_source AS catalogSource, catalog_source_id AS catalogSourceId,
      imdb_id AS imdbId, title, release_year AS releaseYear, language, overview, genres, poster_url AS posterUrl,
      poster_credit_url AS posterCreditUrl, imdb_rating AS imdbRating, imdb_vote_count AS imdbVoteCount,
      imdb_rating_checked_at AS imdbRatingCheckedAt, status, auction_count AS auctionCount
    FROM room_movies WHERE room_code = ? ORDER BY added_at, id`).all(roomCode)
  const current = db.prepare(`SELECT a.id, a.highest_bid AS highestBid, a.highest_bidder_id AS highestBidderId,
      a.started_at AS startedAt, a.ends_at AS endsAt, m.id AS movieId, m.title, m.release_year AS releaseYear,
      m.language, m.overview, m.genres, m.poster_url AS posterUrl, m.catalog_source AS catalogSource,
      m.catalog_source_id AS catalogSourceId, m.imdb_id AS imdbId, m.poster_credit_url AS posterCreditUrl,
      m.imdb_rating AS imdbRating, m.imdb_vote_count AS imdbVoteCount,
      m.imdb_rating_checked_at AS imdbRatingCheckedAt
    FROM auctions a JOIN room_movies m ON m.id = a.room_movie_id
    WHERE a.room_code = ? AND a.status = 'ACTIVE'`).get(roomCode)
  const currentAuction = current ? {
    id: current.id, highestBid: current.highestBid, highestBidderId: current.highestBidderId,
    highestBidderName: players.find(player => player.playerId === current.highestBidderId)?.username || null,
    startedAt: current.startedAt, endsAt: current.endsAt,
    movie: { id: current.movieId, title: current.title, releaseYear: current.releaseYear, language: current.language,
      overview: current.overview, genres: current.genres, posterUrl: current.posterUrl,
      catalogSource: current.catalogSource, catalogSourceId: current.catalogSourceId, imdbId: current.imdbId,
      posterCreditUrl: current.posterCreditUrl,
      imdbRating: current.imdbRating, imdbVoteCount: current.imdbVoteCount,
      imdbRatingCheckedAt: current.imdbRatingCheckedAt },
    passedPlayerIds: db.prepare('SELECT player_id FROM auction_passes WHERE auction_id = ?').all(current.id).map(row => row.player_id),
  } : null
  const collections = db.prepare(`SELECT c.player_id AS playerId, c.purchase_price AS purchasePrice,
      c.rating_snapshot AS ratingSnapshot, m.genres AS genres, m.id AS movieId, m.title, m.release_year AS releaseYear,
      m.language, m.poster_url AS posterUrl, m.poster_credit_url AS posterCreditUrl,
      m.catalog_source AS catalogSource, m.catalog_source_id AS catalogSourceId,
      m.imdb_id AS imdbId, m.imdb_rating AS imdbRating, m.imdb_vote_count AS imdbVoteCount
    FROM player_collections c JOIN room_movies m ON m.id = c.room_movie_id
    WHERE c.room_code = ? ORDER BY c.acquired_at`).all(roomCode)
  const options = db.prepare('SELECT genre_bonus AS genreBonus, powerups FROM room_options WHERE room_code = ?').get(roomCode) || { genreBonus: 0, powerups: 0 }
  const powerupsUsed = db.prepare('SELECT player_id AS playerId, kind FROM powerups_used WHERE room_code = ?').all(roomCode)
  if (options.genreBonus) for (const p of players) {
    const counts = {}
    for (const c of collections) if (c.playerId === p.playerId) { const genre = String(c.genres || '').split(',')[0].trim(); if (genre) counts[genre] = (counts[genre] || 0) + 1 }
    p.genreBonus = Object.values(counts).reduce((sum, n) => sum + Math.floor(n / 3), 0)
    p.totalRating = Number(p.totalRating || 0) + p.genreBonus
  }
  const hideRatings = list => list.map(m => m.status === 'SOLD' ? m : { ...m, imdbRating: null, imdbVoteCount: null })
  const ratingsComplete = players.length > 0 && players.every(player =>
    player.collectionCount === room.movies_per_player && player.ratedMovieCount === room.movies_per_player)
  const sortedPlayers = [...players].sort((left, right) =>
    right.totalRating - left.totalRating || left.totalSpent - right.totalSpent || right.highestMovieRating - left.highestMovieRating)
  let rank = 0
  const leaderboard = sortedPlayers.map((player, index) => {
    const previous = sortedPlayers[index - 1]
    const sameStanding = previous && player.totalRating === previous.totalRating &&
      player.totalSpent === previous.totalSpent && player.highestMovieRating === previous.highestMovieRating
    if (!sameStanding) rank = index + 1
    return { ...player, rank: room.status === 'FINISHED' && ratingsComplete ? rank : null, isWinner: room.status === 'FINISHED' && ratingsComplete && rank === 1 }
  })
  const ratingsPending = players.some(player => player.ratedMovieCount < player.collectionCount)
  const bidHistory = current ? db.prepare('SELECT b.player_id AS playerId, p.username, b.amount, b.created_at AS at FROM auction_bids b LEFT JOIN room_players p ON p.room_code = ? AND p.player_id = b.player_id WHERE b.auction_id = ? ORDER BY b.created_at DESC LIMIT 8').all(roomCode, current.id) : []
  return {
    roomCode: room.room_code, roomName: room.room_name, adminPlayerId: room.admin_player_id,
    languages: decodeLanguages(room.language), releaseYearFrom: room.year_from, releaseYearTo: room.year_to,
    startingBudget: room.starting_budget, startingMovieBid: room.starting_bid, moviesPerPlayer: room.movies_per_player,
    auctionTimer: room.auction_timer, minimumBidIncrement: room.min_bid_increment,
    maxPlayers: room.max_players, visibility: room.visibility, status: room.status,
    createdAt: room.created_at, bidHistory, players, movies: hideRatings(movies), collections,
    currentAuction: currentAuction && { ...currentAuction, movie: { ...currentAuction.movie, imdbRating: null, imdbVoteCount: null } },
    options: { genreBonus: Boolean(options.genreBonus), powerups: Boolean(options.powerups) }, powerupsUsed,
    ratingsComplete, ratingsPending, leaderboard,
    winnerIds: leaderboard.filter(player => player.isWinner).map(player => player.playerId),
  }
}

export function broadcastRoom(io, roomCode) {
  const room = readRoom(roomCode)
  if (room) io.to(roomCode).emit('room_updated', room)
}

db.exec(`CREATE TABLE IF NOT EXISTS kicked_players (room_code TEXT, player_id TEXT, PRIMARY KEY (room_code, player_id));
CREATE TRIGGER IF NOT EXISTS block_kicked BEFORE INSERT ON room_players
WHEN EXISTS (SELECT 1 FROM kicked_players k WHERE k.room_code = NEW.room_code AND k.player_id = NEW.player_id)
BEGIN SELECT RAISE(ABORT, 'You were removed from this room.'); END;`)

db.exec(`CREATE TABLE IF NOT EXISTS room_options (room_code TEXT PRIMARY KEY, genre_bonus INTEGER NOT NULL DEFAULT 0, powerups INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS powerups_used (room_code TEXT, player_id TEXT, kind TEXT, PRIMARY KEY (room_code, player_id));`)

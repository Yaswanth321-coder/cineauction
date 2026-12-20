import { fileURLToPath } from 'node:url'
import 'dotenv/config'
import { randomBytes, randomUUID } from 'node:crypto'
import http from 'node:http'
import express from 'express'
import cors from 'cors'
import { rateLimit } from 'express-rate-limit'
import { Server } from 'socket.io'
import { z } from 'zod'
import { broadcastRoom, db, readRoom } from './database.js'
import { loadMovieCatalog } from './movieCatalog.js'
import { addImdbRatings, hydrateImdbRatings } from './imdbRatings.js'
import { findMovieMusic } from './movieMusic.js'
import { hydrateWikidataImages } from './wikidataCatalog.js'

const app = express()
const server = http.createServer(app)
const allowedOrigin = process.env.CLIENT_ORIGIN ?? 'http://localhost:5173'
function originAllowed(origin) {
  if (!origin || origin === allowedOrigin) return true
  return /^http:\/\/(localhost|127\.0\.0\.1|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}):5173$/.test(origin)
}
const corsOptions = { origin: (origin, callback) => callback(null, originAllowed(origin)), methods: ['GET', 'POST'] }
const io = new Server(server, { cors: corsOptions })
const roomLetters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const movieLanguages = ['English', 'Hindi', 'Telugu', 'Tamil', 'Malayalam', 'Kannada', 'Japanese', 'Korean', 'French']
const bidInput = z.object({ roomCode: z.string().min(6).max(6), playerId: z.string().uuid(), amount: z.number().int().positive().max(1000000000) })
const createRoomInput = z.object({
  playerId: z.string().uuid(), username: z.string().trim().min(2).max(24),
  settings: z.object({
    roomName: z.string().trim().min(3).max(40), languages: z.array(z.enum(movieLanguages)).min(1).max(movieLanguages.length),
    releaseYearFrom: z.number().int().min(1900).max(2035), releaseYearTo: z.number().int().min(1900).max(2035),
    startingBudget: z.number().int().min(3000000).max(1000000000),
    startingMovieBid: z.number().int().min(100000).max(1000000000),
    moviesPerPlayer: z.union([z.literal(5), z.literal(10)]),
    auctionTimer: z.union([z.literal(5), z.literal(10)]), minimumBidIncrement: z.number().int().min(100000).max(100000000),
    maxPlayers: z.number().int().min(2).max(8), visibility: z.enum(['PRIVATE', 'PUBLIC']),
    heroes: z.array(z.string().trim().min(2).max(40)).max(12).optional(),
    customTitles: z.array(z.string().trim().min(1).max(100)).max(80).optional(),
    genreBonus: z.boolean().optional(), powerups: z.boolean().optional(),
  }),
})
const joinRoomInput = z.object({ playerId: z.string().uuid(), username: z.string().trim().min(2).max(24) })

app.disable('x-powered-by')
app.use(cors(corsOptions))
app.use(express.json({ limit: '32kb' }))
app.use('/api', rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: 'draft-8', legacyHeaders: false }))
app.get('/api/health', (_req, res) => res.json({ status: 'ok', service: 'cinebid-api', storage: 'sqlite' }))

function makeRoomCode() {
  const bytes = randomBytes(6)
  return [...bytes].map(byte => roomLetters[byte % roomLetters.length]).join('')
}

function isMember(roomCode, playerId) {
  return Boolean(db.prepare('SELECT 1 FROM room_players WHERE room_code = ? AND player_id = ?').get(roomCode, playerId))
}

const auctionTimers = new Map()
const PAUSED = 8e15 // a paused auction stores PAUSED + time left
function scheduleAuction(roomCode, auctionId, endsAt) {
  clearTimeout(auctionTimers.get(roomCode))
  if (endsAt >= PAUSED) return
  const timer = setTimeout(() => settleAuction(roomCode, auctionId), Math.max(0, endsAt - Date.now()))
  auctionTimers.set(roomCode, timer)
}

function finishRoom(roomCode) {
  db.prepare("UPDATE rooms SET status = 'FINISHED' WHERE room_code = ?").run(roomCode)
  const room = readRoom(roomCode)
  io.to(roomCode).emit('game_finished', { room, ratingsPending: !room.ratingsComplete })
  broadcastRoom(io, roomCode)
}

function openNextAuction(roomCode) {
  const room = readRoom(roomCode)
  if (!room || room.status !== 'IN_PROGRESS') return
  if (room.players.every(player => player.collectionCount >= room.moviesPerPlayer)) return finishRoom(roomCode)
  const movie = db.prepare("SELECT * FROM room_movies WHERE room_code = ? AND status = 'AVAILABLE' ORDER BY auction_count, added_at, id LIMIT 1").get(roomCode)
  if (!movie) {
    io.to(roomCode).emit('error_message', { message: 'The movie catalog ran out before every collection was complete. Create a new room with a wider year range or more languages.' })
    return
  }
  const auctionId = randomUUID()
  const startedAt = Date.now()
  const endsAt = startedAt + room.auctionTimer * 1000
  db.exec('BEGIN IMMEDIATE')
  try {
    db.prepare("INSERT INTO auctions (id, room_code, room_movie_id, highest_bid, started_at, ends_at, status) VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE')")
      .run(auctionId, roomCode, movie.id, room.startingMovieBid, startedAt, endsAt)
    db.prepare("UPDATE room_movies SET status = 'AUCTIONING' WHERE id = ?").run(movie.id)
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
  scheduleAuction(roomCode, auctionId, endsAt)
  const state = readRoom(roomCode)
  io.to(roomCode).emit('new_movie', state.currentAuction?.movie)
  io.to(roomCode).emit('auction_started', state.currentAuction)
  io.to(roomCode).emit('auction_timer', { endsAt })
  broadcastRoom(io, roomCode)
}

function settleAuction(roomCode, auctionId) {
  const auction = db.prepare("SELECT * FROM auctions WHERE id = ? AND room_code = ? AND status = 'ACTIVE'").get(auctionId, roomCode)
  if (!auction) return
  // A previous timer can already be queued when a bid extends the clock.
  if (auction.ends_at > Date.now()) return scheduleAuction(roomCode, auctionId, auction.ends_at)
  clearTimeout(auctionTimers.get(roomCode))
  auctionTimers.delete(roomCode)
  const room = readRoom(roomCode)
  if (!room) return
  let sold = false
  let winner = null
  db.exec('BEGIN IMMEDIATE')
  try {
    if (auction.highest_bidder_id) {
      const player = db.prepare('SELECT * FROM room_players WHERE room_code = ? AND player_id = ?').get(roomCode, auction.highest_bidder_id)
      const count = db.prepare('SELECT COUNT(*) AS count FROM player_collections WHERE room_code = ? AND player_id = ?').get(roomCode, auction.highest_bidder_id).count
      const remainingSlots = room.moviesPerPlayer - count
      const reserve = Math.max(0, remainingSlots - 1) * room.startingMovieBid
      const alreadyOwned = db.prepare('SELECT 1 FROM player_collections WHERE room_code = ? AND player_id = ? AND room_movie_id = ?').get(roomCode, auction.highest_bidder_id, auction.room_movie_id)
      if (player && remainingSlots > 0 && !alreadyOwned && player.remaining_budget - auction.highest_bid >= reserve) {
        const ratingSnapshot = db.prepare('SELECT imdb_rating AS rating FROM room_movies WHERE id = ?').get(auction.room_movie_id).rating
        db.prepare('INSERT INTO player_collections (id, room_code, player_id, room_movie_id, purchase_price, rating_snapshot, acquired_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
          .run(randomUUID(), roomCode, auction.highest_bidder_id, auction.room_movie_id, auction.highest_bid, ratingSnapshot, Date.now())
        db.prepare('UPDATE room_players SET remaining_budget = remaining_budget - ? WHERE room_code = ? AND player_id = ?')
          .run(auction.highest_bid, roomCode, auction.highest_bidder_id)
        db.prepare("UPDATE room_movies SET status = 'SOLD' WHERE id = ?").run(auction.room_movie_id)
        db.prepare("UPDATE auctions SET status = 'SOLD' WHERE id = ?").run(auctionId)
        winner = { playerId: auction.highest_bidder_id, amount: auction.highest_bid }
        sold = true
      }
    }
    if (!sold) {
      db.prepare("UPDATE auctions SET status = 'UNSOLD' WHERE id = ?").run(auctionId)
      db.prepare("UPDATE room_movies SET status = 'AVAILABLE', auction_count = auction_count + 1, added_at = ? WHERE id = ?")
        .run(Date.now(), auction.room_movie_id)
    }
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
  if (sold) {
    const movie = db.prepare('SELECT title FROM room_movies WHERE id = ?').get(auction.room_movie_id)
    io.to(roomCode).emit('auction_won', { ...winner, movieTitle: movie.title })
    io.to(roomCode).emit('budget_updated', { playerId: winner.playerId, remainingBudget: db.prepare('SELECT remaining_budget FROM room_players WHERE room_code = ? AND player_id = ?').get(roomCode, winner.playerId).remaining_budget })
    io.to(roomCode).emit('collection_updated', { playerId: winner.playerId })
  } else {
    const movie = db.prepare('SELECT title FROM room_movies WHERE id = ?').get(auction.room_movie_id)
    io.to(roomCode).emit('auction_unsold', { movieTitle: movie.title })
  }
  const updatedRoom = readRoom(roomCode)
  if (updatedRoom.players.every(player => player.collectionCount >= updatedRoom.moviesPerPlayer)) return finishRoom(roomCode)
  broadcastRoom(io, roomCode)
  openNextAuction(roomCode)
}

function bidderLimits(room, player, currentHighest, hasLeader) {
  const remainingSlots = room.moviesPerPlayer - player.collectionCount
  const reserve = Math.max(0, remainingSlots - 1) * room.startingMovieBid
  const maxBid = player.remainingBudget - reserve
  const nextBid = hasLeader ? currentHighest + room.minimumBidIncrement : currentHighest
  return { maxBid, nextBid, remainingSlots }
}

app.post('/api/rooms', async (req, res) => {
  const parsed = createRoomInput.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: 'Check the room settings and try again.' })
  const { playerId, username, settings } = parsed.data
  if (settings.releaseYearTo < settings.releaseYearFrom) return res.status(400).json({ error: 'Ending year must be after the starting year.' })
  if (settings.startingBudget < settings.startingMovieBid * settings.moviesPerPlayer) {
    return res.status(400).json({ error: 'Each player budget must cover the opening bid for every movie slot.' })
  }
  let movieCatalog
  try {
    movieCatalog = await addImdbRatings(await loadMovieCatalog(settings))
  } catch (error) {
    const details = error instanceof Error ? error.message : ''
    const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError'
    const message = details === 'fetch failed' || timedOut
      ? 'Could not connect to the movie catalog. Check that the API server has internet access and try again.'
      : details || 'The movie catalog could not be loaded. Try again.'
    return res.status(503).json({ error: message })
  }
  let roomCode
  let inserted = false
  for (let attempt = 0; attempt < 8 && !inserted; attempt += 1) {
    roomCode = makeRoomCode()
    try {
      db.exec('BEGIN IMMEDIATE')
      db.prepare(`INSERT INTO rooms (id, room_code, room_name, admin_player_id, language, year_from, year_to, starting_budget, starting_bid, movies_per_player, auction_timer, min_bid_increment, max_players, visibility)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(randomUUID(), roomCode, settings.roomName, playerId, JSON.stringify(settings.languages), settings.releaseYearFrom, settings.releaseYearTo, settings.startingBudget, settings.startingMovieBid, settings.moviesPerPlayer, settings.auctionTimer, settings.minimumBidIncrement, settings.maxPlayers, settings.visibility)
      db.prepare('INSERT INTO room_players (room_code, player_id, username, ready, remaining_budget) VALUES (?, ?, ?, 1, ?)').run(roomCode, playerId, username, settings.startingBudget)
      const addMovie = db.prepare(`INSERT INTO room_movies
        (id, room_code, tmdb_id, catalog_source, catalog_source_id, imdb_id, imdb_rating, imdb_vote_count, imdb_rating_checked_at, poster_credit_url, image_checked_at, title, release_year, language, overview, genres, poster_url, added_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      movieCatalog.forEach((movie, index) => addMovie.run(randomUUID(), roomCode, movie.tmdbId, movie.source, movie.sourceId, movie.imdbId || null,
        movie.imdbRating ?? null, movie.imdbVoteCount ?? null, movie.imdbRatingCheckedAt || null, movie.posterCreditUrl || null,
        movie.imageCheckedAt || null, movie.title, movie.releaseYear, movie.language, movie.overview, movie.genres, movie.posterUrl, Date.now() + index))
      db.prepare('INSERT OR REPLACE INTO room_options (room_code, genre_bonus, powerups) VALUES (?, ?, ?)').run(roomCode, settings.genreBonus ? 1 : 0, settings.powerups ? 1 : 0)
      db.exec('COMMIT')
      inserted = true
    } catch (error) {
      try { db.exec('ROLLBACK') } catch {}
      if (!String(error.message).includes('UNIQUE')) throw error
    }
  }
  if (!inserted) return res.status(503).json({ error: 'Could not generate a room code. Try again.' })
  res.status(201).json(readRoom(roomCode))
})

app.post('/api/rooms/:roomCode/join', (req, res) => {
  const parsed = joinRoomInput.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: 'Enter a valid player name.' })
  const roomCode = req.params.roomCode.toUpperCase()
  const room = readRoom(roomCode)
  if (!room) return res.status(404).json({ error: 'Room code not found.' })
  const { playerId, username } = parsed.data
  if (room.status !== 'LOBBY') return res.status(409).json({ error: 'This game has already started.' })
  if (!isMember(roomCode, playerId) && room.players.length >= room.maxPlayers) return res.status(409).json({ error: 'This room is full.' })
  db.prepare('INSERT INTO room_players (room_code, player_id, username, remaining_budget) VALUES (?, ?, ?, ?) ON CONFLICT(room_code, player_id) DO UPDATE SET username = excluded.username')
    .run(roomCode, playerId, username, room.startingBudget)
  const updated = readRoom(roomCode)
  io.to(roomCode).emit('player_joined', { playerId, username })
  broadcastRoom(io, roomCode)
  res.status(200).json(updated)
})

app.get('/api/rooms/:roomCode/music', async (req, res) => {
  const roomCode = req.params.roomCode.toUpperCase()
  const playerId = req.query.playerId
  const movieId = String(req.query.movieId || '')
  if (!playerId || !isMember(roomCode, playerId)) return res.status(403).json({ error: 'Join the room before loading its soundtrack.' })
  const movie = db.prepare(`SELECT id, title, release_year AS releaseYear, language FROM room_movies
    WHERE room_code = ? AND id = ? AND status = 'AUCTIONING'`).get(roomCode, movieId)
  if (!movie) return res.status(404).json({ error: 'This movie is not the active auction lot.' })
  res.json(await findMovieMusic(movie))
})

app.get('/api/rooms/:roomCode', async (req, res) => {
  const roomCode = req.params.roomCode.toUpperCase()
  let room = readRoom(roomCode)
  if (!room) return res.status(404).json({ error: 'Room code not found.' })
  if (!req.query.playerId || !isMember(roomCode, req.query.playerId)) return res.status(403).json({ error: 'Join the room to view its details.' })
  try {
    const hydration = await Promise.allSettled([hydrateWikidataImages(roomCode), hydrateImdbRatings(roomCode)])
    const imagesUpdated = hydration[0].status === 'fulfilled' && hydration[0].value > 0
    const ratingsUpdated = hydration[1].status === 'fulfilled' && hydration[1].value > 0
    if (imagesUpdated || ratingsUpdated) {
      broadcastRoom(io, roomCode)
      room = readRoom(roomCode)
    }
  } catch {
    // Keep the lobby usable if an optional image source is unavailable.
  }
  res.json(room)
})

io.on('connection', (socket) => {
  socket.on('join_room', ({ roomCode, playerId } = {}) => {
    if (!roomCode || !playerId || !isMember(String(roomCode).toUpperCase(), playerId)) {
      socket.emit('error_message', { message: 'Join this room before connecting to its lobby.' })
      return
    }
    const normalizedCode = String(roomCode).toUpperCase()
    socket.join(normalizedCode)
    socket.emit('room_updated', readRoom(normalizedCode))
  })

  socket.on('watch_room', ({ roomCode } = {}) => {
    const code = String(roomCode || '').toUpperCase().slice(0, 6)
    if (!readRoom(code)) return socket.emit('error_message', { message: 'That room was not found.' })
    socket.join(code)
    socket.emit('room_updated', readRoom(code))
  })

  socket.on('player_ready', ({ roomCode, playerId, ready } = {}) => {
    const normalizedCode = String(roomCode || '').toUpperCase()
    const room = readRoom(normalizedCode)
    if (!room || !isMember(normalizedCode, playerId)) {
      socket.emit('error_message', { message: 'You are not a player in this room.' })
      return
    }
    if (room.status !== 'LOBBY') {
      socket.emit('error_message', { message: 'Readiness is locked after a game starts.' })
      return
    }
    db.prepare('UPDATE room_players SET ready = ? WHERE room_code = ? AND player_id = ?').run(ready ? 1 : 0, normalizedCode, playerId)
    broadcastRoom(io, normalizedCode)
  })

  socket.on('start_auction', ({ roomCode, playerId } = {}) => {
    const normalizedCode = String(roomCode || '').toUpperCase()
    const room = readRoom(normalizedCode)
    if (!room || room.adminPlayerId !== playerId) {
      socket.emit('error_message', { message: 'Only the room host can start the game.' })
      return
    }
    if (room.status !== 'LOBBY') {
      socket.emit('error_message', { message: 'This auction has already started.' })
      return
    }
    if (room.players.length < 2 || room.players.some(player => !player.ready)) {
      socket.emit('error_message', { message: 'At least two players must join and everyone must be ready.' })
      return
    }
    const requiredLots = room.players.length * room.moviesPerPlayer
    const availableLots = db.prepare("SELECT COUNT(*) AS count FROM room_movies WHERE room_code = ? AND status = 'AVAILABLE'").get(normalizedCode).count
    if (availableLots < requiredLots) {
      socket.emit('error_message', { message: `The loaded movie catalog is short by ${requiredLots - availableLots} films. Create a new room with a wider year range or more languages.` })
      return
    }
    db.prepare("UPDATE rooms SET status = 'IN_PROGRESS' WHERE room_code = ? AND status = 'LOBBY'").run(normalizedCode)
    openNextAuction(normalizedCode)
  })

  const hostOf = ({ roomCode, playerId } = {}) => {
    if (typeof roomCode !== 'string' || typeof playerId !== 'string') return null
    const found = readRoom(roomCode)
    return found && found.adminPlayerId === playerId ? found : null
  }

  socket.on('chat', ({ roomCode, playerId, text, emoji } = {}) => {
    if (typeof roomCode !== 'string' || typeof playerId !== 'string') return
    const found = readRoom(roomCode)
    if (!found || !isMember(found.roomCode, playerId) || Date.now() - (socket.data.lastChat || 0) < 600) return
    socket.data.lastChat = Date.now()
    const message = { id: randomUUID(), playerId, username: found.players.find(p => p.playerId === playerId).username,
      text: String(text || '').slice(0, 140), emoji: ['🔥', '😂', '😮', '👏', '💸'].includes(emoji) ? emoji : '' }
    if (message.text || message.emoji) io.to(found.roomCode).emit('chat_message', message)
  })

  socket.on('skip_movie', payload => {
    const found = hostOf(payload)
    const active = found && db.prepare("SELECT id FROM auctions WHERE room_code = ? AND status = 'ACTIVE'").get(found.roomCode)
    if (!active) return
    db.prepare('UPDATE auctions SET highest_bidder_id = NULL, ends_at = ? WHERE id = ?').run(Date.now() - 1, active.id)
    settleAuction(found.roomCode, active.id)
  })

  socket.on('set_timer', payload => {
    const found = hostOf(payload)
    if (!found || ![5, 10].includes(payload.seconds)) return
    db.prepare('UPDATE rooms SET auction_timer = ? WHERE room_code = ?').run(payload.seconds, found.roomCode)
    broadcastRoom(io, found.roomCode)
  })

  socket.on('rematch', payload => {
    const found = hostOf(payload)
    if (found && typeof payload.newCode === 'string') io.to(found.roomCode).emit('rematch', { newCode: payload.newCode.toUpperCase().slice(0, 6) })
  })

  socket.on('use_powerup', ({ roomCode, playerId, kind } = {}) => {
    if (typeof roomCode !== 'string' || typeof playerId !== 'string' || !['freeze', 'peek'].includes(kind)) return
    const room = readRoom(roomCode)
    if (!room || !room.options.powerups || room.status !== 'IN_PROGRESS' || !isMember(room.roomCode, playerId)) return
    const auction = db.prepare("SELECT * FROM auctions WHERE room_code = ? AND status = 'ACTIVE'").get(room.roomCode)
    if (!auction || auction.ends_at >= PAUSED || auction.ends_at <= Date.now()) return socket.emit('error_message', { message: 'Use a power-up while a movie is being auctioned.' })
    if (db.prepare('SELECT 1 FROM powerups_used WHERE room_code = ? AND player_id = ?').get(room.roomCode, playerId)) return socket.emit('error_message', { message: 'You already used your power-up.' })
    let peek = null
    if (kind === 'freeze') {
      const endsAt = auction.ends_at + Math.min(5000, room.auctionTimer * 500)
      db.prepare('UPDATE auctions SET ends_at = ? WHERE id = ?').run(endsAt, auction.id)
      clearTimeout(auctionTimers.get(room.roomCode))
      scheduleAuction(room.roomCode, auction.id, endsAt)
    } else {
      peek = db.prepare('SELECT title, imdb_rating AS rating, imdb_vote_count AS votes FROM room_movies WHERE id = ?').get(auction.room_movie_id)
    }
    db.prepare('INSERT INTO powerups_used (room_code, player_id, kind) VALUES (?, ?, ?)').run(room.roomCode, playerId, kind)
    io.to(room.roomCode).emit('powerup_used', { username: room.players.find(p => p.playerId === playerId).username, kind })
    if (peek) socket.emit('peek_result', peek)
    broadcastRoom(io, room.roomCode)
  })

  socket.on('toggle_pause', ({ roomCode, playerId } = {}) => {
    const room = readRoom(roomCode)
    if (!room || room.adminPlayerId !== playerId) return
    const auction = db.prepare("SELECT * FROM auctions WHERE room_code = ? AND status = 'ACTIVE'").get(room.roomCode)
    if (!auction) return socket.emit('error_message', { message: 'Try pausing again in a moment.' })
    const paused = auction.ends_at >= PAUSED
    const endsAt = paused ? Date.now() + auction.ends_at - PAUSED : PAUSED + Math.max(1000, auction.ends_at - Date.now())
    db.prepare('UPDATE auctions SET ends_at = ? WHERE id = ?').run(endsAt, auction.id)
    clearTimeout(auctionTimers.get(room.roomCode))
    scheduleAuction(room.roomCode, auction.id, endsAt)
    broadcastRoom(io, room.roomCode)
  })

  socket.on('kick_player', ({ roomCode, playerId, targetId } = {}) => {
    const room = readRoom(roomCode)
    if (!room || room.adminPlayerId !== playerId || targetId === playerId) return
    const code = room.roomCode
    db.prepare('INSERT OR IGNORE INTO kicked_players (room_code, player_id) VALUES (?, ?)').run(code, targetId)
    db.prepare("UPDATE room_movies SET status = 'AVAILABLE' WHERE id IN (SELECT room_movie_id FROM player_collections WHERE room_code = ? AND player_id = ?)").run(code, targetId)
    db.prepare('DELETE FROM player_collections WHERE room_code = ? AND player_id = ?').run(code, targetId)
    db.prepare("UPDATE auctions SET highest_bidder_id = NULL, highest_bid = ? WHERE room_code = ? AND status = 'ACTIVE' AND highest_bidder_id = ?").run(room.startingMovieBid, code, targetId)
    db.prepare('DELETE FROM room_players WHERE room_code = ? AND player_id = ?').run(code, targetId)
    broadcastRoom(io, code)
  })

  socket.on('place_bid', (payload = {}) => {
    const parsed = bidInput.safeParse(payload)
    if (!parsed.success) return socket.emit('error_message', { message: 'Enter a valid bid amount.' })
    const { roomCode: rawCode, playerId, amount } = parsed.data
    const roomCode = rawCode.toUpperCase()
    const room = readRoom(roomCode)
    if (!room || !isMember(roomCode, playerId)) return socket.emit('error_message', { message: 'Join this room before bidding.' })
    if (room.status !== 'IN_PROGRESS' || !room.currentAuction) return socket.emit('error_message', { message: 'There is no active auction.' })
    const auction = db.prepare("SELECT * FROM auctions WHERE id = ? AND status = 'ACTIVE'").get(room.currentAuction.id)
    if (!auction || auction.ends_at >= 8e15 || auction.ends_at <= Date.now()) return socket.emit('error_message', { message: 'This bidding window has ended.' })
    if (db.prepare('SELECT 1 FROM auction_passes WHERE auction_id = ? AND player_id = ?').get(auction.id, playerId)) return socket.emit('error_message', { message: 'You passed on this movie and cannot bid in this round.' })
    const player = room.players.find(person => person.playerId === playerId)
    const { maxBid, nextBid, remainingSlots } = bidderLimits(room, player, auction.highest_bid, Boolean(auction.highest_bidder_id))
    if (auction.highest_bidder_id === playerId) return socket.emit('error_message', { message: 'You are leading. Wait for another player to bid.' })
    if (remainingSlots <= 0) return socket.emit('error_message', { message: 'Your collection is complete.' })
    if (amount < nextBid) return socket.emit('error_message', { message: `Your bid must be at least ${nextBid.toLocaleString('en-IN')}.` })
    if (amount > maxBid) return socket.emit('error_message', { message: `Your budget must keep ${Math.max(0, remainingSlots - 1)} movie opening bids reserved.` })
    db.exec('BEGIN IMMEDIATE')
    try {
      db.prepare('INSERT INTO auction_bids (id, auction_id, player_id, amount, created_at) VALUES (?, ?, ?, ?, ?)').run(randomUUID(), auction.id, playerId, amount, Date.now())
      const endsAt = Date.now() + room.auctionTimer * 1000
      db.prepare('UPDATE auctions SET highest_bid = ?, highest_bidder_id = ?, ends_at = ? WHERE id = ? AND status = \'ACTIVE\'').run(amount, playerId, endsAt, auction.id)
      db.exec('COMMIT')
      scheduleAuction(roomCode, auction.id, endsAt)
      io.to(roomCode).emit('bid_updated', { auctionId: auction.id, amount, playerId, username: player.username, endsAt })
      io.to(roomCode).emit('auction_timer', { endsAt })
      broadcastRoom(io, roomCode)
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  })

  socket.on('pass_auction', ({ roomCode: rawCode, playerId } = {}) => {
    const roomCode = String(rawCode || '').toUpperCase()
    const room = readRoom(roomCode)
    if (!room || !isMember(roomCode, playerId) || room.status !== 'IN_PROGRESS' || !room.currentAuction) return socket.emit('error_message', { message: 'There is no active auction for you to pass.' })
    const auction = db.prepare("SELECT * FROM auctions WHERE id = ? AND status = 'ACTIVE'").get(room.currentAuction.id)
    if (!auction || auction.ends_at >= 8e15 || auction.ends_at <= Date.now()) return socket.emit('error_message', { message: 'This bidding window has ended.' })
    if (auction.highest_bidder_id === playerId) return socket.emit('error_message', { message: 'Your bid is currently leading; it remains active until the timer ends.' })
    db.prepare('INSERT OR IGNORE INTO auction_passes (auction_id, player_id) VALUES (?, ?)').run(auction.id, playerId)
    io.to(roomCode).emit('room_updated', readRoom(roomCode))
    const minimumNext = auction.highest_bidder_id ? auction.highest_bid + room.minimumBidIncrement : auction.highest_bid
    const canStillBid = room.players.filter(player => {
      const limits = bidderLimits(room, player, auction.highest_bid, Boolean(auction.highest_bidder_id))
      return limits.remainingSlots > 0 && limits.maxBid >= minimumNext
    })
    const unpassed = canStillBid.filter(player => !db.prepare('SELECT 1 FROM auction_passes WHERE auction_id = ? AND player_id = ?').get(auction.id, player.playerId))
    if (!unpassed.length) settleAuction(roomCode, auction.id)
  })
})

for (const active of db.prepare("SELECT room_code AS roomCode, id, ends_at AS endsAt FROM auctions WHERE status = 'ACTIVE'").all()) {
  scheduleAuction(active.roomCode, active.id, active.endsAt)
}

const port = Number(process.env.PORT ?? 3001)
// Serve the built website (client/dist) from this server.
const site = new URL('../../client/dist/', import.meta.url)
app.use(express.static(fileURLToPath(site)))
app.use((request, response, next) => {
  if (request.method !== 'GET' || request.path.startsWith('/api')) return next()
  response.sendFile(fileURLToPath(new URL('index.html', site)), error => error && next())
})

server.listen(port, '0.0.0.0', () => console.log(`CineBid API listening on http://localhost:${port}`))

import { db } from './database.js'

const ratingsApiUrl = process.env.IMDB_RATINGS_API_URL || 'https://api.agregarr.org/api/ratings'
const ratingsCache = new Map()
const cacheLifetime = 12 * 60 * 60 * 1000
const roomAttempts = new Map()

function validImdbId(value) {
  return typeof value === 'string' && /^tt\d+$/.test(value)
}

function normalizeRating(value) {
  if (!value || typeof value !== 'object' || !validImdbId(value.imdbId)) return null
  if (value.rating == null || value.rating === '') return null
  const rating = Number(value.rating)
  const votes = Number(value.votes)
  if (!Number.isFinite(rating) || rating < 0 || rating > 10) return null
  return {
    imdbRating: Math.round(rating * 10) / 10,
    imdbVoteCount: value.votes != null && value.votes !== '' && Number.isFinite(votes) && votes >= 0 ? Math.trunc(votes) : null,
  }
}

export async function lookupImdbRatings(imdbIds) {
  const ids = [...new Set(imdbIds.filter(validImdbId))]
  const ratings = new Map()
  const checkedIds = new Set()
  const now = Date.now()
  const pending = []

  for (const id of ids) {
    const cached = ratingsCache.get(id)
    if (cached && cached.expiresAt > now) {
      checkedIds.add(id)
      if (cached.rating) ratings.set(id, cached.rating)
    } else {
      pending.push(id)
    }
  }

  for (let offset = 0; offset < pending.length; offset += 100) {
    const batch = pending.slice(offset, offset + 100)
    try {
      const url = new URL(ratingsApiUrl)
      batch.forEach(id => url.searchParams.append('id', id))
      const response = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(10000) })
      if (!response.ok) continue
      const result = await response.json()
      if (!Array.isArray(result)) continue

      const values = new Map()
      for (const entry of result) {
        const rating = normalizeRating(entry)
        if (rating) values.set(entry.imdbId, rating)
      }
      const expiresAt = Date.now() + cacheLifetime
      for (const id of batch) {
        const rating = values.get(id) || null
        ratingsCache.set(id, { rating, expiresAt })
        checkedIds.add(id)
        if (rating) ratings.set(id, rating)
      }
    } catch {
      // A rating outage must not prevent a room from being created or played.
    }
  }

  return { ratings, checkedIds }
}

export async function addImdbRatings(movies) {
  const moviesNeedingRatings = movies.filter(movie => movie.imdbRating == null || movie.imdbVoteCount == null)
  const { ratings, checkedIds } = await lookupImdbRatings(moviesNeedingRatings.map(movie => movie.imdbId))
  const checkedAt = Date.now()
  return movies.map(movie => {
    const rating = ratings.get(movie.imdbId)
    return {
      ...movie,
      imdbRating: movie.imdbRating ?? rating?.imdbRating ?? null,
      imdbVoteCount: movie.imdbVoteCount ?? rating?.imdbVoteCount ?? null,
      imdbRatingCheckedAt: movie.imdbRatingCheckedAt ?? (checkedIds.has(movie.imdbId) ? checkedAt : null),
    }
  })
}

export async function hydrateImdbRatings(roomCode) {
  const now = Date.now()
  if (now - (roomAttempts.get(roomCode) || 0) < 10 * 60 * 1000) return 0
  const room = db.prepare('SELECT status FROM rooms WHERE room_code = ?').get(roomCode)
  if (!room || !['LOBBY', 'IN_PROGRESS', 'FINISHED'].includes(room.status)) return 0
  roomAttempts.set(roomCode, now)

  const movies = db.prepare(`SELECT id, imdb_id AS imdbId FROM room_movies
    WHERE room_code = ? AND imdb_rating IS NULL AND imdb_id IS NOT NULL
      AND (imdb_rating_checked_at IS NULL OR imdb_rating_checked_at < ?)`)
    .all(roomCode, now - 24 * 60 * 60 * 1000)
  const { ratings, checkedIds } = movies.length
    ? await lookupImdbRatings(movies.map(movie => movie.imdbId))
    : { ratings: new Map(), checkedIds: new Set() }

  db.exec('BEGIN IMMEDIATE')
  try {
    const update = db.prepare(`UPDATE room_movies SET imdb_rating = COALESCE(?, imdb_rating),
      imdb_vote_count = COALESCE(?, imdb_vote_count), imdb_rating_checked_at = ?
      WHERE id = ? AND imdb_rating IS NULL`)
    let updatedMovies = 0
    for (const movie of movies) {
      if (checkedIds.has(movie.imdbId)) {
        const rating = ratings.get(movie.imdbId)
        update.run(rating?.imdbRating ?? null, rating?.imdbVoteCount ?? null, now, movie.id)
        updatedMovies += 1
      }
    }
    const snapshotUpdates = room.status !== 'LOBBY'
      ? db.prepare(`UPDATE player_collections SET rating_snapshot = (
          SELECT imdb_rating FROM room_movies WHERE id = player_collections.room_movie_id
        ) WHERE room_code = ? AND rating_snapshot IS NULL AND EXISTS (
          SELECT 1 FROM room_movies WHERE id = player_collections.room_movie_id AND imdb_rating IS NOT NULL
        )`).run(roomCode).changes
      : 0
    db.exec('COMMIT')
    return updatedMovies + snapshotUpdates
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

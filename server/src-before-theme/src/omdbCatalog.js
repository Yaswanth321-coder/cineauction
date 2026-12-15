import { randomInt } from 'node:crypto'
import { loadWikidataCatalog } from './wikidataCatalog.js'

const endpoint = 'https://www.omdbapi.com/'
const detailsCache = new Map()
const cacheLifetime = 12 * 60 * 60 * 1000

function shuffle(items) {
  for (let index = items.length - 1; index > 0; index -= 1) {
    const other = randomInt(index + 1)
    ;[items[index], items[other]] = [items[other], items[index]]
  }
  return items
}

function parseRating(value) {
  if (!value || value === 'N/A') return null
  const rating = Number(value)
  return Number.isFinite(rating) && rating >= 0 && rating <= 10 ? Math.round(rating * 10) / 10 : null
}

function parseVotes(value) {
  if (!value || value === 'N/A') return null
  const votes = Number(String(value).replaceAll(',', ''))
  return Number.isSafeInteger(votes) && votes >= 0 ? votes : null
}

function validPoster(value) {
  if (!value || value === 'N/A') return null
  try {
    const url = new URL(value)
    return url.protocol === 'https:' ? url.toString() : null
  } catch {
    return null
  }
}

async function requestOmdb(params, apiKey) {
  const url = new URL(endpoint)
  url.searchParams.set('apikey', apiKey)
  url.searchParams.set('plot', 'short')
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value)
  const response = await fetch(url, {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(9000),
  })
  if (!response.ok) throw new Error(`OMDb is temporarily unavailable (HTTP ${response.status}).`)
  const result = await response.json()
  if (result.Response === 'True') return result
  const error = String(result.Error || '')
  if (/invalid api key/i.test(error)) throw new Error('OMDb rejected the API key. Check OMDB_API_KEY in server/.env.')
  if (/request limit|limit reached/i.test(error)) throw new Error('The OMDb daily request limit was reached. Try again tomorrow or use a higher-limit key.')
  return null
}

async function lookupMovie(candidate, apiKey) {
  const cacheKey = candidate.imdbId || `${candidate.title}|${candidate.releaseYear}`.toLocaleLowerCase()
  const cached = detailsCache.get(cacheKey)
  let details = cached && cached.expiresAt > Date.now() ? cached.details : null
  if (!cached || cached.expiresAt <= Date.now()) {
    if (candidate.imdbId && /^tt\d+$/.test(candidate.imdbId)) {
      details = await requestOmdb({ i: candidate.imdbId }, apiKey)
    }
    if (!details) {
      details = await requestOmdb({ t: candidate.title, y: String(candidate.releaseYear), type: 'movie' }, apiKey)
    }
    detailsCache.set(cacheKey, { details, expiresAt: Date.now() + cacheLifetime })
  }

  const imdbId = String(details?.imdbID || candidate.imdbId || '')
  if (!details || details.Type !== 'movie' || !/^tt\d+$/.test(imdbId)) {
    return null
  }

  const posterUrl = validPoster(details.Poster)
  const imdbUrl = `https://www.imdb.com/title/${imdbId}/`
  const movie = {
    ...candidate,
    source: 'OMDb',
    sourceId: imdbId,
    tmdbId: null,
    imdbId,
    title: String(details.Title || candidate.title).trim() || candidate.title,
    releaseYear: candidate.releaseYear,
    overview: details.Plot && details.Plot !== 'N/A' ? String(details.Plot).trim().slice(0, 2000) : candidate.overview,
    genres: details.Genre && details.Genre !== 'N/A' ? String(details.Genre).trim().slice(0, 300) : candidate.genres,
    posterUrl: posterUrl || candidate.posterUrl,
    posterCreditUrl: posterUrl ? imdbUrl : candidate.posterCreditUrl,
    imdbRating: parseRating(details.imdbRating),
    imdbVoteCount: parseVotes(details.imdbVotes),
    imdbRatingCheckedAt: Date.now(),
  }
  return movie
}

async function mapWithConcurrency(items, concurrency, mapper) {
  const results = new Array(items.length)
  let nextIndex = 0
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (nextIndex < items.length) {
      const index = nextIndex++
      results[index] = await mapper(items[index])
    }
  }))
  return results
}

export async function loadOmdbCatalog(settings, apiKey) {
  const candidates = await loadWikidataCatalog(settings)
  const enriched = await mapWithConcurrency(candidates, 6, movie => lookupMovie(movie, apiKey))
  const unique = new Map()
  for (const movie of enriched.filter(Boolean)) {
    const key = movie.imdbId || `${movie.title.toLocaleLowerCase()}|${movie.releaseYear}`
    if (!unique.has(key)) unique.set(key, movie)
  }

  const catalog = [...unique.values()]
  const requiredCount = settings.maxPlayers * settings.moviesPerPlayer
  if (catalog.length < requiredCount) {
    throw new Error(`OMDb matched ${catalog.length} movies for the selected cinema categories and years; this room needs at least ${requiredCount}. Try a wider year range or more categories.`)
  }
  return shuffle(catalog)
}

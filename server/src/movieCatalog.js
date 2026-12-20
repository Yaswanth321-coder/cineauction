import { randomInt } from 'node:crypto'
import { loadWikidataCatalog } from './wikidataCatalog.js'

const languageCatalog = {
  English: { code: 'en', locale: 'en-US' },
  Hindi: { code: 'hi', locale: 'hi-IN' },
  Telugu: { code: 'te', locale: 'te-IN' },
  Tamil: { code: 'ta', locale: 'ta-IN' },
  Malayalam: { code: 'ml', locale: 'ml-IN' },
  Kannada: { code: 'kn', locale: 'kn-IN' },
  Japanese: { code: 'ja', locale: 'ja-JP' },
  Korean: { code: 'ko', locale: 'ko-KR' },
  French: { code: 'fr', locale: 'fr-FR' },
}

function shuffle(items) {
  for (let index = items.length - 1; index > 0; index -= 1) {
    const other = randomInt(index + 1)
    ;[items[index], items[other]] = [items[other], items[index]]
  }
  return items
}

async function discoverPage(language, settings, page, token) {
  const params = new URLSearchParams({
    include_adult: 'false',
    include_video: 'false',
    language: 'en-US',
    page: String(page),
    'primary_release_date.gte': `${settings.releaseYearFrom}-01-01`,
    'primary_release_date.lte': `${settings.releaseYearTo}-12-31`,
    sort_by: 'popularity.desc',
    with_original_language: languageCatalog[language].code,
    ...(settings._cast ? { with_cast: settings._cast } : {}),
  })
  const response = await fetch(`https://api.themoviedb.org/3/discover/movie?${params}`, {
    headers: { accept: 'application/json', Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(12000),
  })
  if (response.status === 401 || response.status === 403) throw new Error('The movie catalog rejected its TMDB token. Check TMDB_API_READ_ACCESS_TOKEN in server/.env.')
  if (!response.ok) throw new Error(`The movie catalog is temporarily unavailable (TMDB ${response.status}). Try creating the room again.`)
  const result = await response.json()
  return (result.results || []).flatMap(movie => {
    const releaseYear = Number(movie.release_date?.slice(0, 4))
    const title = String(movie.title || '').trim() || String(movie.original_title || '').trim()
    if (!movie.id || !title || !Number.isInteger(releaseYear)) return []
    return [{
      tmdbId: movie.id,
      title,
      releaseYear,
      language,
      overview: String(movie.overview || '').trim().slice(0, 2000),
      genres: genreNames(movie.genre_ids),
      posterUrl: movie.poster_path ? `https://image.tmdb.org/t/p/w500${movie.poster_path}` : null,
      posterCreditUrl: movie.poster_path ? `https://www.themoviedb.org/movie/${movie.id}` : null,
    }]
  })
}

async function loadTmdbCatalog(settings, token) {
  const requiredCount = settings.maxPlayers * settings.moviesPerPlayer
  const targetCount = Math.min(100, requiredCount + 20)
  const languages = settings.languages
  const pagesPerLanguage = Math.max(1, Math.ceil(targetCount / languages.length / 20))
  const moviePools = new Map(languages.map(language => [language, new Map()]))
  const seenIds = new Set()
  const seenTitleYears = new Set()

  async function loadPage(language, page) {
    const movies = await discoverPage(language, settings, page, token)
    const pool = moviePools.get(language)
    for (const movie of movies) {
      const titleYear = `${movie.title.toLocaleLowerCase()}|${movie.releaseYear}`
      if (seenIds.has(movie.tmdbId) || seenTitleYears.has(titleYear)) continue
      seenIds.add(movie.tmdbId)
      seenTitleYears.add(titleYear)
      pool.set(movie.tmdbId, movie)
    }
  }

  for (let page = 1; page <= pagesPerLanguage; page += 1) {
    await Promise.all(languages.map(language => loadPage(language, page)))
  }

  const countMovies = () => [...moviePools.values()].reduce((sum, pool) => sum + pool.size, 0)
  for (let page = pagesPerLanguage + 1; page <= 10 && countMovies() < requiredCount; page += 1) {
    await Promise.all(languages.map(language => loadPage(language, page)))
  }

  if (countMovies() < requiredCount) {
    throw new Error(`TMDB found only ${countMovies()} movies for these languages and years; this room needs at least ${requiredCount}. Widen the year range or choose more languages.`)
  }

  const languagePools = [...moviePools.values()].map(pool => [...pool.values()])
  const catalog = []
  for (let index = 0; catalog.length < targetCount; index += 1) {
    let added = false
    for (const pool of languagePools) {
      if (pool[index]) {
        catalog.push(pool[index])
        added = true
        if (catalog.length >= targetCount) break
      }
    }
    if (!added) break
  }
  return shuffle(catalog).map(movie => ({ ...movie, source: 'TMDB', sourceId: String(movie.tmdbId) }))
}

// IMDb IDs are needed for ratings, and TMDB's discover results don't include them.
async function attachImdbIds(movies, token) {
  const result = []
  for (let start = 0; start < movies.length; start += 10) {
    result.push(...await Promise.all(movies.slice(start, start + 10).map(async movie => {
      try {
        const response = await fetch(`https://api.themoviedb.org/3/movie/${movie.tmdbId}/external_ids`, {
          headers: { accept: 'application/json', Authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(12000),
        })
        if (!response.ok) return { ...movie, imdbId: null }
        const ids = await response.json()
        return { ...movie, imdbId: ids.imdb_id || null }
      } catch {
        return { ...movie, imdbId: null }
      }
    })))
  }
  return result
}

export async function loadMovieCatalog(settings) {
  const token = process.env.TMDB_API_READ_ACCESS_TOKEN?.trim()
  if (settings.customTitles?.length) {
    if (!token) throw new Error('A custom movie list needs a TMDB token on the server.')
    return attachImdbIds(await loadCustomCatalog(settings, token), token)
  }
  if (settings.heroes?.length) {
    if (!token) throw new Error('Choosing heroes needs a TMDB token on the server.')
    const ids = await findHeroIds(settings.heroes, token)
    if (!ids.length) throw new Error('Could not find those heroes on TMDB.')
    settings = { ...settings, _cast: ids.join('|') }
  }
  if (token) {
    try {
      return await attachImdbIds(await loadTmdbCatalog(settings, token), token)
    } catch (error) {
      if (settings.heroes?.length) throw error
      console.warn('TMDB failed, using Wikidata instead:', error.cause?.code || error.message)
    }
  } else {
    console.warn('TMDB_API_READ_ACCESS_TOKEN is not set, using Wikidata.')
  }
  return loadWikidataCatalog(settings)
}

async function findHeroIds(names, token) {
  const ids = await Promise.all(names.slice(0, 12).map(async name => {
    const response = await fetch('https://api.themoviedb.org/3/search/person?' + new URLSearchParams({ query: name, language: 'en-US' }), {
      headers: { accept: 'application/json', Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(12000),
    })
    if (!response.ok) throw new Error('TMDB could not look up ' + name + '.')
    return (await response.json()).results?.[0]?.id
  }))
  return ids.filter(Boolean)
}

const languageNames = Object.fromEntries(Object.entries(languageCatalog).map(([name, item]) => [item.code, name]))

async function loadCustomCatalog(settings, token) {
  const found = new Map()
  const missing = []
  const lines = settings.customTitles
  for (let start = 0; start < lines.length; start += 8) {
    await Promise.all(lines.slice(start, start + 8).map(async line => {
      const match = line.match(/^(.*?)\s*\((\d{4})\)\s*$/)
      const query = (match ? match[1] : line).trim()
      const search = new URLSearchParams({ query, include_adult: 'false', language: 'en-US', ...(match ? { year: match[2] } : {}) })
      const response = await fetch('https://api.themoviedb.org/3/search/movie?' + search, {
        headers: { accept: 'application/json', Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(12000),
      })
      if (!response.ok) throw new Error('TMDB could not search for "' + query + '".')
      const movie = (await response.json()).results?.[0]
      const releaseYear = Number(movie?.release_date?.slice(0, 4))
      if (!movie || !Number.isInteger(releaseYear)) { missing.push(line); return }
      found.set(movie.id, {
        tmdbId: movie.id,
        title: String(movie.title || movie.original_title || '').trim(),
        releaseYear,
        language: languageNames[movie.original_language] || 'English',
        overview: String(movie.overview || '').trim().slice(0, 2000),
        genres: genreNames(movie.genre_ids),
        posterUrl: movie.poster_path ? 'https://image.tmdb.org/t/p/w500' + movie.poster_path : null,
        posterCreditUrl: movie.poster_path ? 'https://www.themoviedb.org/movie/' + movie.id : null,
      })
    }))
  }
  const needed = settings.maxPlayers * settings.moviesPerPlayer
  if (found.size < needed) throw new Error('Found ' + found.size + ' of ' + lines.length + ' titles' + (missing.length ? ' (not found: ' + missing.slice(0, 5).join(', ') + ')' : '') + '. Add at least ' + needed + ' movies.')
  return shuffle([...found.values()]).map(movie => ({ ...movie, source: 'TMDB', sourceId: String(movie.tmdbId) }))
}

const GENRES = { 28: 'Action', 12: 'Adventure', 16: 'Animation', 35: 'Comedy', 80: 'Crime', 99: 'Documentary', 18: 'Drama', 10751: 'Family', 14: 'Fantasy', 36: 'History', 27: 'Horror', 10402: 'Music', 9648: 'Mystery', 10749: 'Romance', 878: 'Science Fiction', 53: 'Thriller', 10752: 'War', 37: 'Western' }
function genreNames(ids) { return (ids || []).map(id => GENRES[id]).filter(Boolean).join(', ') }

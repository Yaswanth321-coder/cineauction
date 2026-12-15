import { randomInt } from 'node:crypto'
import { db } from './database.js'

const languageItems = {
  English: { id: 'Q1860', code: 'en', wiki: 'en.wikipedia.org' },
  Hindi: { id: 'Q1568', code: 'hi', wiki: 'hi.wikipedia.org' },
  Telugu: { id: 'Q8097', code: 'te', wiki: 'te.wikipedia.org' },
  Tamil: { id: 'Q5885', code: 'ta', wiki: 'ta.wikipedia.org' },
  Malayalam: { id: 'Q36236', code: 'ml', wiki: 'ml.wikipedia.org' },
  Kannada: { id: 'Q33673', code: 'kn', wiki: 'kn.wikipedia.org' },
  Japanese: { id: 'Q5287', code: 'ja', wiki: 'ja.wikipedia.org' },
  Korean: { id: 'Q9176', code: 'ko', wiki: 'ko.wikipedia.org' },
  French: { id: 'Q150', code: 'fr', wiki: 'fr.wikipedia.org' },
}

const cachedCatalogs = new Map()
const cacheLifetime = 15 * 60 * 1000
const roomImageAttempts = new Map()

function shuffle(items) {
  for (let index = items.length - 1; index > 0; index -= 1) {
    const other = randomInt(index + 1)
    ;[items[index], items[other]] = [items[other], items[index]]
  }
  return items
}

function sparqlFor(settings, perLanguageLimit) {
  const startDate = `${settings.releaseYearFrom}-01-01T00:00:00Z`
  const endDate = `${settings.releaseYearTo + 1}-01-01T00:00:00Z`
  const branches = settings.languages.map(language => {
    const item = languageItems[language]
    return `{
      {
        SELECT ?movie (MIN(?rawDate) AS ?releaseDate) WHERE {
          ?movie wdt:P31 wd:Q11424 ; wdt:P364 wd:${item.id} ; wdt:P577 ?rawDate .
          FILTER(?rawDate >= "${startDate}"^^xsd:dateTime && ?rawDate < "${endDate}"^^xsd:dateTime)
        }
        GROUP BY ?movie
        ORDER BY DESC(?releaseDate)
        LIMIT ${perLanguageLimit}
      }
      BIND(wd:${item.id} AS ?language)
      BIND("${language}" AS ?languageName)
      BIND("en" AS ?titleLanguage)
      BIND(<https://en.wikipedia.org/> AS ?wiki)
    }`
  })

  return `
    SELECT ?movie ?languageName ?releaseDate ?title ?overview ?image ?imdbId ?article WHERE {
      ${branches.join(' UNION ')}
      OPTIONAL { ?movie rdfs:label ?localizedTitle . FILTER(LANG(?localizedTitle) = ?titleLanguage) }
      OPTIONAL { ?movie rdfs:label ?englishTitle . FILTER(LANG(?englishTitle) = "en") }
      BIND(COALESCE(?localizedTitle, ?englishTitle) AS ?title)
      OPTIONAL { ?movie schema:description ?localizedOverview . FILTER(LANG(?localizedOverview) = ?titleLanguage) }
      OPTIONAL { ?movie schema:description ?englishOverview . FILTER(LANG(?englishOverview) = "en") }
      BIND(COALESCE(?localizedOverview, ?englishOverview) AS ?overview)
      OPTIONAL { ?movie wdt:P18 ?image }
      OPTIONAL { ?movie wdt:P345 ?imdbId }
      OPTIONAL { ?localizedArticle schema:about ?movie ; schema:isPartOf ?wiki }
      OPTIONAL { ?englishArticle schema:about ?movie ; schema:isPartOf <https://en.wikipedia.org/> }
      BIND(COALESCE(?localizedArticle, ?englishArticle) AS ?article)
    }
  `
}

function imageUrl(fileUri) {
  if (!fileUri) return null
  const url = new URL(fileUri)
  url.protocol = 'https:'
  url.searchParams.set('width', '500')
  return url.toString()
}

function imageCreditUrl(fileUri) {
  if (!fileUri) return null
  const fileName = decodeURIComponent(new URL(fileUri).pathname.split('/').pop())
  return `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(fileName)}`
}

function articleTitle(articleUrl) {
  try {
    const url = new URL(articleUrl)
    if (!url.hostname.endsWith('.wikipedia.org') || !url.pathname.startsWith('/wiki/')) return null
    return decodeURIComponent(url.pathname.slice('/wiki/'.length)).replaceAll('_', ' ')
  } catch {
    return null
  }
}

function normalizeTitle(title) {
  return title.replaceAll('_', ' ').trim().toLocaleLowerCase()
}

async function loadWikipediaThumbnails(movies, contactUrl) {
  const byWiki = new Map()
  for (const movie of movies) {
    if (movie.posterUrl || !movie.articleUrl) continue
    const title = articleTitle(movie.articleUrl)
    if (!title) continue
    const host = new URL(movie.articleUrl).hostname
    if (!byWiki.has(host)) byWiki.set(host, [])
    byWiki.get(host).push({ movie, title })
  }

  for (const [host, pages] of byWiki) {
    for (let offset = 0; offset < pages.length; offset += 50) {
      const batch = pages.slice(offset, offset + 50)
      const body = new URLSearchParams({
        action: 'query', format: 'json', formatversion: '2', prop: 'pageimages',
        piprop: 'thumbnail', pithumbsize: '500', redirects: '1',
        titles: batch.map(page => page.title).join('|'),
      })
      try {
        const response = await fetch(`https://${host}/w/api.php`, {
          method: 'POST',
          headers: {
            accept: 'application/json',
            'content-type': 'application/x-www-form-urlencoded;charset=UTF-8',
            'user-agent': `CineBid/0.1 (${contactUrl})`,
          },
          body,
          signal: AbortSignal.timeout(12000),
        })
        if (!response.ok) continue
        const result = await response.json()
        const byTitle = new Map(batch.map(page => [normalizeTitle(page.title), page.movie]))
        for (const item of [...(result.query?.normalized || []), ...(result.query?.redirects || [])]) {
          const movie = byTitle.get(normalizeTitle(item.from))
          if (movie) byTitle.set(normalizeTitle(item.to), movie)
        }
        for (const page of result.query?.pages || []) {
          if (!page.thumbnail?.source) continue
          const movie = byTitle.get(normalizeTitle(page.title))
          if (movie) {
            movie.posterUrl = page.thumbnail.source.replace(/^http:/, 'https:')
            movie.posterCreditUrl = movie.articleUrl
          }
        }
      } catch {
        // Catalog titles remain usable when optional thumbnail lookup fails.
      }
    }
  }
}

export async function loadWikidataCatalog(settings) {
  const requiredCount = settings.maxPlayers * settings.moviesPerPlayer
  const targetCount = Math.min(100, requiredCount + 20)
  const cacheKey = JSON.stringify([settings.languages, settings.releaseYearFrom, settings.releaseYearTo, targetCount])
  const cached = cachedCatalogs.get(cacheKey)
  if (cached && cached.expiresAt > Date.now()) return shuffle([...cached.movies])

  const perLanguageLimit = Math.min(120, Math.max(20, Math.ceil(targetCount / settings.languages.length) + 20))
  const body = new URLSearchParams({ query: sparqlFor(settings, perLanguageLimit), format: 'json' })
  const contactUrl = process.env.CINEBID_CONTACT_URL || process.env.CLIENT_ORIGIN || 'http://localhost:5173/'
  const response = await fetch('https://query.wikidata.org/sparql', {
    method: 'POST',
    headers: {
      accept: 'application/sparql-results+json',
      'content-type': 'application/x-www-form-urlencoded;charset=UTF-8',
      'user-agent': `CineBid/0.1 (${contactUrl})`,
    },
    body,
    signal: AbortSignal.timeout(25000),
  })
  if (response.status === 429) throw new Error('The open movie catalog is busy. Wait a moment and create the room again.')
  if (!response.ok) throw new Error(`The open movie catalog is temporarily unavailable (Wikidata ${response.status}). Try again.`)

  const result = await response.json()
  const pools = new Map(settings.languages.map(language => [language, new Map()]))
  const seenIds = new Set()
  const seenTitleYears = new Set()
  for (const row of result.results?.bindings || []) {
    const id = row.movie?.value?.match(/\/(Q\d+)$/)?.[1]
    const releaseDate = row.releaseDate?.value || ''
    const releaseYear = Number(releaseDate.slice(0, 4))
    const title = String(row.title?.value || '').trim()
    const language = row.languageName?.value
    if (!id || !title || !Number.isInteger(releaseYear) || !pools.has(language)) continue
    const titleYear = `${title.toLocaleLowerCase()}|${releaseYear}`
    if (seenIds.has(id) || seenTitleYears.has(titleYear)) continue
    seenIds.add(id)
    seenTitleYears.add(titleYear)
    pools.get(language).set(id, {
      source: 'Wikidata', sourceId: id, tmdbId: null,
      title, releaseYear, language,
      overview: String(row.overview?.value || '').trim().slice(0, 2000),
      genres: '', posterUrl: imageUrl(row.image?.value), posterCreditUrl: imageCreditUrl(row.image?.value),
      articleUrl: row.article?.value || null,
      imdbId: row.imdbId?.value || null,
    })
  }

  const languagePools = [...pools.values()].map(pool => [...pool.values()])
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
  if (catalog.length < requiredCount) {
    throw new Error(`Wikidata found only ${catalog.length} movies for these languages and years; this room needs at least ${requiredCount}. Widen the year range or choose more languages.`)
  }

  await loadWikipediaThumbnails(catalog, contactUrl)
  const imageCheckedAt = Date.now()
  // Leave misses eligible for the sitelink-based backfill on room load.
  catalog.filter(movie => movie.posterUrl).forEach(movie => { movie.imageCheckedAt = imageCheckedAt })
  cachedCatalogs.set(cacheKey, { movies: catalog, expiresAt: Date.now() + cacheLifetime })
  return shuffle([...catalog])
}

export async function hydrateWikidataImages(roomCode) {
  const now = Date.now()
  const previousAttempt = roomImageAttempts.get(roomCode) || 0
  if (now - previousAttempt < 10 * 60 * 1000) return 0
  roomImageAttempts.set(roomCode, now)

  const movies = db.prepare(`SELECT id, catalog_source_id AS sourceId, language
    FROM room_movies WHERE room_code = ? AND catalog_source = 'Wikidata'
      AND poster_url IS NULL AND (image_checked_at IS NULL OR image_checked_at < ?)
      AND catalog_source_id IS NOT NULL`).all(roomCode, now - 24 * 60 * 60 * 1000)
  if (!movies.length) return 0

  const contactUrl = process.env.CINEBID_CONTACT_URL || process.env.CLIENT_ORIGIN || 'http://localhost:5173/'
  const userAgent = `CineBid/0.1 (${contactUrl})`
  const entities = new Map()
  for (let offset = 0; offset < movies.length; offset += 50) {
    const batch = movies.slice(offset, offset + 50)
    const body = new URLSearchParams({ action: 'wbgetentities', ids: batch.map(movie => movie.sourceId).join('|'), props: 'sitelinks', format: 'json' })
    const response = await fetch('https://www.wikidata.org/w/api.php', {
      method: 'POST', headers: { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded;charset=UTF-8', 'user-agent': userAgent },
      body, signal: AbortSignal.timeout(12000),
    })
    if (!response.ok) return 0
    const result = await response.json()
    for (const entity of Object.values(result.entities || {})) entities.set(entity.id, entity)
  }

  const checked = new Set()
  const posterByMovie = new Map()
  const groupedPages = new Map()
  for (const movie of movies) {
    const sitelinks = entities.get(movie.sourceId)?.sitelinks || {}
    const preferredWiki = 'enwiki'
    const article = sitelinks[preferredWiki] || sitelinks.enwiki
    if (!article?.url || !article.title) {
      checked.add(movie.id)
      continue
    }
    const host = new URL(article.url).hostname
    if (!groupedPages.has(host)) groupedPages.set(host, [])
    groupedPages.get(host).push({ movie, article })
  }

  for (const [host, pages] of groupedPages) {
    for (let offset = 0; offset < pages.length; offset += 50) {
      const batch = pages.slice(offset, offset + 50)
      const body = new URLSearchParams({
        action: 'query', format: 'json', formatversion: '2', prop: 'pageimages',
        piprop: 'thumbnail', pithumbsize: '500', redirects: '1',
        titles: batch.map(entry => entry.article.title).join('|'),
      })
      const response = await fetch(`https://${host}/w/api.php`, {
        method: 'POST', headers: { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded;charset=UTF-8', 'user-agent': userAgent },
        body, signal: AbortSignal.timeout(12000),
      })
      if (!response.ok) continue
      const result = await response.json()
      const byTitle = new Map(batch.map(entry => [normalizeTitle(entry.article.title), entry]))
      for (const item of [...(result.query?.normalized || []), ...(result.query?.redirects || [])]) {
        const entry = byTitle.get(normalizeTitle(item.from))
        if (entry) byTitle.set(normalizeTitle(item.to), entry)
      }
      for (const page of result.query?.pages || []) {
        const entry = byTitle.get(normalizeTitle(page.title))
        if (!entry) continue
        checked.add(entry.movie.id)
        if (page.thumbnail?.source) posterByMovie.set(entry.movie.id, {
          posterUrl: page.thumbnail.source.replace(/^http:/, 'https:'), posterCreditUrl: entry.article.url,
        })
      }
      for (const entry of batch) checked.add(entry.movie.id)
    }
  }

  if (!checked.size) return 0
  db.exec('BEGIN IMMEDIATE')
  try {
    const update = db.prepare(`UPDATE room_movies SET poster_url = COALESCE(?, poster_url),
      poster_credit_url = COALESCE(?, poster_credit_url), image_checked_at = ? WHERE id = ?`)
    for (const movie of movies) {
      if (!checked.has(movie.id)) continue
      const poster = posterByMovie.get(movie.id)
      update.run(poster?.posterUrl || null, poster?.posterCreditUrl || null, Date.now(), movie.id)
    }
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
  return posterByMovie.size
}

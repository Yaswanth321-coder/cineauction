const deezerSearch = 'https://api.deezer.com/search'
const youtubeSearch = 'https://www.googleapis.com/youtube/v3/search'
const youtubeCache = new Map()

function previewTrack(track) {
  if (!track?.preview || !track?.title || !track?.link) return null
  let previewUrl
  let trackUrl
  try {
    previewUrl = new URL(track.preview)
    trackUrl = new URL(track.link)
  } catch {
    return null
  }
  const validPreviewHost = previewUrl.hostname === 'dzcdn.net' || previewUrl.hostname.endsWith('.dzcdn.net')
  const validTrackHost = trackUrl.hostname === 'deezer.com' || trackUrl.hostname.endsWith('.deezer.com')
  if (previewUrl.protocol !== 'https:' || !validPreviewHost || trackUrl.protocol !== 'https:' || !validTrackHost) return null
  return {
    id: String(track.id),
    title: String(track.title),
    artist: String(track.artist?.name || 'Unknown artist'),
    album: String(track.album?.title || 'Soundtrack'),
    previewUrl: previewUrl.toString(),
    trackUrl: trackUrl.toString(),
    coverUrl: track.album?.cover_small || null,
  }
}

export async function findMovieMusic(movie) {
  const title = String(movie.title || '').trim().slice(0, 120)
  if (!title) return { tracks: [], videos: [], setupRequired: !process.env.YOUTUBE_API_KEY }

  const queries = [
    `${title} ${movie.releaseYear} soundtrack`,
    `${title} ${movie.releaseYear} OST`,
  ]
  for (const query of queries) {
    try {
      const url = new URL(deezerSearch)
      url.searchParams.set('q', query)
      url.searchParams.set('limit', '8')
      const response = await fetch(url, {
        headers: { accept: 'application/json', 'user-agent': 'CineBid/0.1' },
        signal: AbortSignal.timeout(7000),
      })
      if (!response.ok) continue
      const result = await response.json()
      const tracks = (result.data || []).map(previewTrack).filter(Boolean)
      if (tracks.length) return { tracks, videos: [] }
    } catch {
      // Music lookup is optional and must not interrupt an auction.
    }
  }

  const apiKey = process.env.YOUTUBE_API_KEY?.trim()
  if (!apiKey) return { tracks: [], videos: [], setupRequired: true }

  const language = String(movie.language || '').trim().slice(0, 40)
  const cacheKey = `${title}|${movie.releaseYear}|${language}`.toLocaleLowerCase()
  const cached = youtubeCache.get(cacheKey)
  if (cached && cached.expiresAt > Date.now()) return cached.result

  try {
    const url = new URL(youtubeSearch)
    url.searchParams.set('part', 'snippet')
    url.searchParams.set('q', `${title} ${movie.releaseYear} ${language} official movie soundtrack`)
    url.searchParams.set('type', 'video')
    url.searchParams.set('maxResults', '5')
    url.searchParams.set('key', apiKey)
    const response = await fetch(url, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(7000),
    })
    if (!response.ok) return { tracks: [], videos: [], providerError: true }
    const result = await response.json()
    const videos = (result.items || []).map(item => {
      const id = String(item.id?.videoId || '')
      if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return null
      return {
        id,
        title: String(item.snippet?.title || 'Movie soundtrack'),
        channel: String(item.snippet?.channelTitle || 'YouTube'),
        thumbnailUrl: item.snippet?.thumbnails?.medium?.url || null,
      }
    }).filter(Boolean)
    const match = { tracks: [], videos, setupRequired: false }
    youtubeCache.set(cacheKey, { result: match, expiresAt: Date.now() + 30 * 60 * 1000 })
    return match
  } catch {
    return { tracks: [], videos: [], providerError: true }
  }
}

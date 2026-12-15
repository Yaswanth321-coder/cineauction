import { AdminPanel } from './admin.jsx'
import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { Link, Navigate, Route, Routes, useNavigate, useParams } from 'react-router-dom'
import { io } from 'socket.io-client'
import './dashboard.css'
import './appflow.css'
import './languages.css'
import './auction.css'
import { useAuctionSounds, SoundToggle } from './sound.jsx'
import { Winner } from './winner.jsx'
import { Extras } from './extras.jsx'

const API = import.meta.env.VITE_API_URL || (import.meta.env.PROD ? window.location.origin : `http://${window.location.hostname}:3001`)
const SOCKET = import.meta.env.VITE_SOCKET_URL || API
const CINEMA_CATEGORIES = [
  { name: 'Hollywood', language: 'English' },
  { name: 'Bollywood', language: 'Hindi' },
  { name: 'Tollywood', language: 'Telugu' },
  { name: 'Kollywood', language: 'Tamil' },
  { name: 'Mollywood', language: 'Malayalam' },
  { name: 'Sandalwood', language: 'Kannada' },
  { name: 'Japanese cinema', language: 'Japanese' },
  { name: 'Korean cinema', language: 'Korean' },
  { name: 'French cinema', language: 'French' },
]
const cinemaCategoryForLanguage = language => CINEMA_CATEGORIES.find(category => category.language === language)?.name || language
const formatINR = value => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(value)
const formatCrores = value => `₹${(Number(value || 0) / 10_000_000).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Cr`
const formatRating = value => value != null && Number.isFinite(Number(value)) ? Number(value).toFixed(1) : '—'
const formatVotes = value => value != null && Number.isFinite(Number(value)) ? new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 }).format(Number(value)) : '—'
const SessionContext = createContext(null)
const readSession = () => { try { return JSON.parse(localStorage.getItem('cinebid-player') || 'null') } catch { return null } }
function makeGuestId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID()
  // Random UUID-shaped identifier for local HTTP playtesting on LAN devices.
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, token => {
    const value = Math.floor(Math.random() * 16)
    return (token === 'x' ? value : (value & 0x3) | 0x8).toString(16)
  })
}
function SessionProvider({ children }) {
  const [player, setPlayer] = useState(readSession)
  function enter(name) { const next = { id: makeGuestId(), name: name.trim() }; localStorage.setItem('cinebid-player', JSON.stringify(next)); setPlayer(next); return next }
  function exit() { localStorage.removeItem('cinebid-player'); setPlayer(null) }
  return <SessionContext.Provider value={{ player, enter, exit }}>{children}</SessionContext.Provider>
}
const useSession = () => useContext(SessionContext)

function Home() {
  return <main className="shell">
    <nav className="nav"><Link className="brand" to="/"><span className="brand-mark">C</span>CINEAUCTION</Link><div className="nav-links"><a href="#how">How to play</a><Link to="/play">Enter as player</Link><Link className="button button-small" to="/play">Join the arena <span>↗</span></Link></div></nav>
    <section className="hero"><div className="hero-copy"><div className="eyebrow"><span className="live-dot"/> THE MOVIE AUCTION ARENA</div><h1>Every great film<br/>has a <em>price.</em></h1><p className="lead">Build your dream collection one bid at a time. Read the room, trust your taste, and outscore your friends.</p><div className="actions"><Link className="button" to="/play">Start playing <span>↗</span></Link><Link className="text-link" to="/rooms/join">I have a room code <span>→</span></Link></div><div className="proof"><div className="avatars"><b>R</b><b>M</b><b>A</b><b>+</b></div><span>Pick a room, invite your crew, and play your taste.</span></div></div><div className="poster-stage" aria-label="Illustrated cinema posters"><div className="halo"/><div className="poster poster-back"><span>THE</span><strong>LAST<br/>FRAME</strong><small>A STORY IN EVERY SHOT</small></div><div className="poster poster-front"><span>EXCLUSIVE<br/>SCREENING</span><strong>AFTER<br/>THE<br/><i>GLOW</i></strong><small>THE COLLECTION STARTS HERE</small><div className="poster-line"/></div><div className="float-card"><span className="float-label">AUCTION PREVIEW · ILLUSTRATION</span><b>Build your movie collection</b><div><span>Pick a year · Pick a category</span><strong>LIVE SOON</strong></div></div><div className="vertical-note">CURATE YOUR LEGACY&nbsp; · &nbsp;CURATE YOUR LEGACY</div></div></section>
    <section className="ticker"><span>01 / PICK YOUR ERA</span><i/><span>02 / BID WITH INSTINCT</span><i/><span>03 / OWN THE NIGHT</span><i/><span>★ &nbsp;THE HIGHEST RATING WINS</span></section>
    <section id="how" className="how"><div><div className="eyebrow">MADE FOR MOVIE PEOPLE</div><h2>Know your films.<br/><em>Know when to bid.</em></h2></div><div className="steps"><article><span>01</span><h3>Set the scene</h3><p>Create a room, pick a movie era and cinema category, then invite your crew.</p></article><article><span>02</span><h3>Play the room</h3><p>Bid for the films you love. Every credit counts when your collection is on the line.</p></article><article><span>03</span><h3>Take the crown</h3><p>Stack up your ratings, reveal the leaderboard and settle the debate.</p></article></div></section>
    <footer><Link className="brand" to="/"><span className="brand-mark">C</span>CINEAUCTION</Link><Link to="/credits">About &amp; credits</Link><span>© 2026 CINEAUCTION</span></footer>
  </main>
}

function EntryPage() {
  const { player, enter } = useSession(); const [name, setName] = useState(player?.name || ''); const navigate = useNavigate()
  if (player) return <Navigate to="/dashboard" replace />
  function submit(event) { event.preventDefault(); enter(name); navigate('/dashboard') }
  return <main className="auth-page"><Link className="brand" to="/"><span className="brand-mark">C</span>CINEAUCTION</Link><form className="auth-card" onSubmit={submit}><div className="eyebrow">LOCAL PLAYTEST</div><h1>Pick your name.</h1><p>Guest names are stored in this browser. No account setup is needed for this local playtest.</p><label>PLAYER NAME<input required minLength="2" maxLength="24" autoComplete="nickname" value={name} onChange={e => setName(e.target.value)} placeholder="Your screen name" /></label><button className="button" type="submit">Enter the lobby <span>↗</span></button></form><Link className="back-link" to="/">← Back to the home screen</Link></main>
}

function Dashboard() {
  const { player, exit } = useSession(); if (!player) return <Navigate to="/play" replace />
  return <main className="dashboard-page"><nav className="nav dash-nav"><Link className="brand" to="/"><span className="brand-mark">C</span>CINEAUCTION</Link><div className="nav-links"><span className="player-greeting">{player.name}</span><button className="quiet-button" onClick={exit}>Change player</button></div></nav><section className="dashboard-content"><div className="eyebrow"><span className="live-dot"/> PLAYER LOBBY</div><h1>Good to have you<br/><em>in the room.</em></h1><p className="lead">Create a private screening for your crew or join with a room code.</p><div className="dashboard-actions"><Link className="button" to="/rooms/new">Create a room <span>↗</span></Link><Link className="secondary-button" to="/rooms/join">Join with a room code <span>→</span></Link></div><div className="dashboard-panel"><div><div className="eyebrow">YOUR RECENT GAMES</div><h2>The credits are waiting.</h2><p>Finished auctions will appear here when the game is connected.</p></div><span className="empty-stamp">NO GAMES YET</span></div><p className="preview-note">Local playtest · Guest names are stored in this browser. Share the room code with friends using the same network.</p></section><footer className="dash-footer"><span>PLAY YOUR TASTE.</span><span>© 2026 CINEAUCTION</span></footer></main>
}

async function request(path, options = {}) {
  const response = await fetch(`${API}${path}`, { ...options, headers: { 'Content-Type': 'application/json', ...options.headers } })
  const payload = await response.json().catch(() => ({})); if (!response.ok) throw new Error(payload.error || 'The server could not complete that request.'); return payload
}
function CreateRoom() {
  const { player } = useSession(); const navigate = useNavigate(); const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [languages, setLanguages] = useState(['English'])
  if (!player) return <Navigate to="/play" replace />
  async function submit(event) {
    event.preventDefault(); setError(''); const form = new FormData(event.currentTarget); const settings = Object.fromEntries(form.entries()); settings.languages = [...new Set(form.getAll('languages'))]
    if (!settings.languages.length) { setError('Choose at least one cinema category.'); return }
    setBusy(true)
    settings.startingBudget = Math.round(Number(settings.startingBudgetCrores) * 10_000_000)
    settings.startingMovieBid = Math.round(Number(settings.startingMovieBidLakhs) * 100_000)
    settings.minimumBidIncrement = Math.round(Number(settings.minimumBidIncrementLakhs) * 100_000)
    delete settings.startingBudgetCrores; delete settings.startingMovieBidLakhs; delete settings.minimumBidIncrementLakhs
    for (const key of ['releaseYearFrom','releaseYearTo','moviesPerPlayer','auctionTimer','maxPlayers']) settings[key] = Number(settings[key])
    try { const room = await request('/api/rooms', { method:'POST', body:JSON.stringify({ playerId:player.id, username:player.name, settings }) }); navigate(`/rooms/${room.roomCode}`) } catch (err) { setError(err.message) } finally { setBusy(false) }
  }
  function toggleLanguage(language) { setLanguages(current => current.includes(language) ? current.filter(item => item !== language) : [...current, language]) }
  return <RoomForm title="Set the scene." eyebrow="CREATE A ROOM" onSubmit={submit} error={error} busy={busy} submitLabel="Create room"><div className="presets"><span className="help">New here? Pick a game style, or set your own below. Highest total IMDb rating wins.</span>{[["⚡ Quick game: 5 movies, 5 seconds", 5, 5], ["🙂 Easy start: 5 movies, 10 seconds", 5, 10], ["🍿 Movie night: 10 movies, 10 seconds", 10, 10]].map(([name, movies, time]) => <button type="button" key={name} onClick={event => { const fields = event.currentTarget.form.elements; fields.moviesPerPlayer.value = movies; fields.auctionTimer.value = time }}>{name}</button>)}</div><label>Room name<small className="help">A name your friends will recognise.</small><input name="roomName" required minLength="3" maxLength="40" defaultValue={`${player.name}'s screening`} /></label><fieldset className="language-field"><legend>Which movies do you want?</legend><div className="language-picker">{CINEMA_CATEGORIES.map(category => <label key={category.language} className={`language-chip${languages.includes(category.language) ? ' selected' : ''}`}><input type="checkbox" name="languages" value={category.language} checked={languages.includes(category.language)} onChange={() => toggleLanguage(category.language)} />{category.name} · {category.language}</label>)}</div><span className="field-hint">Choose one or more categories. Each maps to its primary film language for discovery; movie details and posters come from your configured movie catalog.</span></fieldset><div className="field-row"><label>Movies from year<small className="help">Oldest release.</small><input name="releaseYearFrom" type="number" min="1900" max="2035" defaultValue="2000" required /></label><label>To year<small className="help">Newest release.</small><input name="releaseYearTo" type="number" min="1900" max="2035" defaultValue="2026" required /></label></div><div className="field-row"><label>Money per player (₹ crore)<small className="help">Game money. 10 crore = 1000 lakh.</small><input name="startingBudgetCrores" type="number" min="0.3" max="100" step="0.1" defaultValue="10" required /></label><label>How many players<small className="help">2 to 8.</small><input name="maxPlayers" type="number" min="2" max="8" defaultValue="4" required /></label></div><div className="field-row"><label>Starting price (₹ lakh)<small className="help">Each movie’s first bid.</small><input name="startingMovieBidLakhs" type="number" min="1" max="1000" step="1" defaultValue="30" required /></label><label>Movies each player buys<small className="help">More movies, longer game.</small><select name="moviesPerPlayer"><option value="5">5 movies</option><option value="10">10 movies</option></select></label></div><div className="field-row"><label>Smallest raise (₹ lakh)<small className="help">How much higher the next bid must be.</small><input name="minimumBidIncrementLakhs" type="number" min="1" max="1000" step="1" defaultValue="1" required /></label><label>Time to bid<small className="help">Restarts after every bid.</small><select name="auctionTimer"><option value="5">5 seconds</option><option value="10">10 seconds</option></select></label></div><label>Room type<small className="help">Friends can join with your code.</small><select name="visibility"><option value="PRIVATE">Private</option><option value="PUBLIC">Public</option></select></label></RoomForm>
}
function JoinRoom() {
  const { player } = useSession(); const navigate = useNavigate(); const [error, setError] = useState(''); const [busy, setBusy] = useState(false)
  if (!player) return <Navigate to="/play" replace />
  async function submit(event) { event.preventDefault(); setError(''); setBusy(true); const code = new FormData(event.currentTarget).get('roomCode').trim().toUpperCase(); try { const room = await request(`/api/rooms/${encodeURIComponent(code)}/join`, { method:'POST', body:JSON.stringify({ playerId:player.id, username:player.name }) }); navigate(`/rooms/${room.roomCode}`) } catch (err) { setError(err.message) } finally { setBusy(false) } }
  return <RoomForm title="Got a room code?" eyebrow="JOIN YOUR CREW" onSubmit={submit} error={error} busy={busy} submitLabel="Join room"><label>ROOM CODE<input name="roomCode" required minLength="6" maxLength="6" autoCapitalize="characters" placeholder="ABC123" className="room-code-input" /></label><p className="field-hint">Ask the room host for their six-character code.</p></RoomForm>
}
function RoomForm({ title, eyebrow, onSubmit, error, busy, submitLabel, children }) {
  return <main className="auth-page"><Link className="brand" to="/dashboard"><span className="brand-mark">C</span>CINEAUCTION</Link><form className="auth-card room-form" onSubmit={onSubmit}><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>Room settings lock when the auction begins.</p>{children}{error && <div className="form-message" role="alert">{error}</div>}<button className="button" disabled={busy}>{busy ? 'Please wait…' : submitLabel}<span>↗</span></button><Link className="back-link form-back" to="/dashboard">← Back to player lobby</Link></form></main>
}

function MovieArtwork({ movie, sourceUrl }) {
  const [imageFailed, setImageFailed] = useState(false)
  const artPalette = [...movie.title].reduce((total, character) => total + character.charCodeAt(0), 0) % 5
  if (movie.posterUrl && !imageFailed) {
    return <a href={movie.posterCreditUrl || sourceUrl} target="_blank" rel="noreferrer"><img className="movie-artwork-image" src={movie.posterUrl} alt={`Image for ${movie.title}`} loading="lazy" onError={() => setImageFailed(true)} /></a>
  }
  return <div className={`catalog-placeholder art-palette-${artPalette}`} role="img" aria-label={`CineAuction illustrative cover art. Official poster unavailable for ${movie.title}.`}><span>CINEAUCTION · ILLUSTRATIVE ART</span><i aria-hidden="true"/><strong>{movie.title}</strong><small>{movie.releaseYear} · {cinemaCategoryForLanguage(movie.language)}</small></div>
}

function MovieCatalog({ room }) {
  const available = room.movies.filter(movie => movie.status === 'AVAILABLE').length
  const required = room.players.length * room.moviesPerPlayer
  const source = room.movies[0]?.catalogSource || 'Wikidata'
  const catalogName = source === 'TMDB' ? 'TMDB' : source === 'OMDb' ? 'OMDb' : 'Wikidata'
  return <section className="lobby-box movie-catalog-box">
    <div className="lobby-box-head"><h2>Movie catalog</h2><span>{available} available · {required} needed</span></div>
    <p className="field-hint">CineAuction loaded these films for your selected cinema categories and years. They will enter the auction one at a time.</p>
    <div className="movie-catalog-grid">{room.movies.map(movie => {
      const sourceUrl = movie.catalogSourceId
        ? movie.catalogSource === 'Wikidata'
          ? `https://www.wikidata.org/wiki/${movie.catalogSourceId}`
          : movie.catalogSource === 'OMDb'
            ? `https://www.imdb.com/title/${movie.imdbId || movie.catalogSourceId}/`
            : `https://www.themoviedb.org/movie/${movie.catalogSourceId}`
        : 'https://www.wikidata.org'
      return <article className="movie-catalog-card" key={movie.id}>
        <div className="catalog-poster"><MovieArtwork movie={movie} sourceUrl={sourceUrl} /></div>
        <div className="catalog-movie-info"><strong>{movie.title}</strong><span>{movie.releaseYear} · {cinemaCategoryForLanguage(movie.language)} · {movie.language}</span><span className="imdb-score">{movie.imdbRating == null ? (movie.imdbId && movie.imdbRatingCheckedAt == null ? 'IMDb rating lookup pending' : 'IMDb rating not listed') : `IMDb ${formatRating(movie.imdbRating)} / 10 · ${formatVotes(movie.imdbVoteCount)} votes`}</span><span className={`lot-status ${movie.status.toLowerCase()}`}>{movie.status}</span><a className="movie-source-link" href={sourceUrl} target="_blank" rel="noreferrer">{movie.catalogSource === 'OMDb' ? 'IMDb title ↗' : `${catalogName} source ↗`}</a></div>
      </article>
    })}{!room.movies.length && <p className="empty-lots">No catalog results yet. Create a new room with a broader year range or more cinema categories.</p>}</div>
    <p className="catalog-attribution">Movie records from {catalogName}{source === 'Wikidata' ? ' · images from Wikimedia Commons and Wikipedia' : ''} · IMDb scores and vote counts when listed · <Link to="/credits">About &amp; credits</Link></p>
  </section>
}

function Credits() {
  return <main className="auth-page"><Link className="brand" to="/"><span className="brand-mark">C</span>CINEAUCTION</Link><section className="auth-card credits-card"><div className="eyebrow">ABOUT &amp; CREDITS</div><h1>Film data.</h1><p>CineAuction discovers candidate films by the selected cinema categories and year range. When configured, <a href="https://www.themoviedb.org" target="_blank" rel="noreferrer">TMDB ↗</a> supplies movie titles, details and posters; poster links open the matching TMDB page. If TMDB is unavailable, CineAuction falls back to Wikidata and Wikipedia/Wikimedia images.</p><p><a href="https://www.wikidata.org" target="_blank" rel="noreferrer">Wikidata ↗</a> · <a href="https://commons.wikimedia.org" target="_blank" rel="noreferrer">Wikimedia Commons ↗</a> · <a href="https://www.wikipedia.org" target="_blank" rel="noreferrer">Wikipedia ↗</a></p><p>Click a poster to open its source page. IMDb ratings and vote counts are fetched by IMDb title ID using <a href="https://agregarr.org/docs/imdb-ratings/" target="_blank" rel="noreferrer">Agregarr no-key ratings API ↗</a>, which uses IMDb's non-commercial dataset.</p><a className="tmdb-credit" href="https://www.themoviedb.org" target="_blank" rel="noreferrer"><img src="https://www.themoviedb.org/assets/v4/logos/v2/blue_short-8e7b30f73a4020692ccca9c88bafe5dcb6f8a62a4c6bc55cd9ba82bb2cd95f6c.svg" alt="TMDB" /></a><p>This product uses the TMDB API but is not endorsed or certified by TMDB.</p><p>Information courtesy of IMDb (<a href="https://www.imdb.com" target="_blank" rel="noreferrer">imdb.com</a>). Used with permission. IMDb data is provided for personal and non-commercial use.</p><p>Movie soundtrack previews are searched through Deezer. If configured, title-matched YouTube videos play through the embedded YouTube player; playback is local to each device.</p><Link className="back-link" to="/">← Back to CineAuction</Link></section></main>
}

function MovieMusic({ room, player, movie }) {
  const [tracks, setTracks] = useState([])
  const [videos, setVideos] = useState([])
  const [selectedTrackId, setSelectedTrackId] = useState('')
  const [selectedVideoId, setSelectedVideoId] = useState('')
  const [loading, setLoading] = useState(true)
  const [autoPlay, setAutoPlay] = useState(false)
  const [message, setMessage] = useState('Finding music for this film…')
  const audioRef = useRef(null)

  useEffect(() => {
    let active = true
    setLoading(true)
    setTracks([])
    setVideos([])
    setSelectedTrackId('')
    setSelectedVideoId('')
    setAutoPlay(false)
    setMessage('Finding music for this film…')
    audioRef.current?.pause()
    const path = `/api/rooms/${encodeURIComponent(room.roomCode)}/music?playerId=${encodeURIComponent(player.id)}&movieId=${encodeURIComponent(movie.id)}`
    request(path)
      .then(result => {
        if (!active) return
        const found = Array.isArray(result.tracks) ? result.tracks : []
        const foundVideos = Array.isArray(result.videos) ? result.videos : []
        setTracks(found)
        setVideos(foundVideos)
        setSelectedTrackId(found[0]?.id || '')
        setSelectedVideoId(foundVideos[0]?.id || '')
        setMessage(found.length || foundVideos.length ? '' : result.setupRequired
          ? 'No Deezer preview is available. In-room YouTube matching needs a YouTube Data API key in server/.env.'
          : result.providerError
            ? 'YouTube lookup failed. Check the API key and quota in server/.env.'
            : 'No playable preview or matching YouTube video was found for this movie.')
      })
      .catch(() => { if (active) setMessage('Movie music could not be loaded right now.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false; audioRef.current?.pause() }
  }, [room.roomCode, player.id, movie.id])

  const selectedTrack = tracks.find(track => track.id === selectedTrackId)
  const selectedVideo = videos.find(video => video.id === selectedVideoId)
  useEffect(() => {
    if (!autoPlay || !selectedTrack || !audioRef.current) return
    audioRef.current.play().catch(() => setMessage('Press play on the preview. Your browser blocked automatic playback.'))
  }, [autoPlay, selectedTrack])

  function toggleAutoPlay() {
    const next = !autoPlay
    setAutoPlay(next)
    if (next) {
      audioRef.current?.play().catch(() => setMessage('Automatic playback will start when the preview is ready.'))
    } else {
      audioRef.current?.pause()
    }
  }

  const soundtrackSearch = `https://www.youtube.com/results?search_query=${encodeURIComponent(`${movie.title} ${movie.releaseYear} official soundtrack`)}`
  return <section className="movie-music-panel" aria-label={`Music related to ${movie.title}`}>
    <div className="movie-music-heading"><div><div className="eyebrow">MUSIC FROM THIS MOVIE</div><span>Soundtrack search for {movie.title} · controls are local to this device</span></div>
      {selectedTrack && <button className="secondary-button music-autoplay" type="button" aria-pressed={autoPlay} onClick={toggleAutoPlay}>{autoPlay ? 'Auto-play on' : 'Enable auto-play'}</button>}</div>
    {loading && <p className="movie-music-message">{message}</p>}
    {!loading && !tracks.length && !videos.length && <p className="movie-music-message">{message} <a href={soundtrackSearch} target="_blank" rel="noreferrer">Open this movie’s soundtrack on YouTube ↗</a></p>}
    {!loading && (tracks.length > 0 || videos.length > 0) && message && <p className="movie-music-message">{message}</p>}
    {videos.length > 0 && <div className="movie-video-list">{videos.map(video => <button key={video.id} type="button" className={video.id === selectedVideoId ? 'movie-track is-selected' : 'movie-track'} onClick={() => setSelectedVideoId(video.id)} aria-pressed={video.id === selectedVideoId}>
      <span>{video.title}<small>{video.channel}</small></span>{video.thumbnailUrl && <img src={video.thumbnailUrl} alt="" loading="lazy" />}
    </button>)}</div>}
    {selectedVideo && <div className="movie-video-player"><iframe key={selectedVideo.id} src={`https://www.youtube-nocookie.com/embed/${selectedVideo.id}?rel=0`} title={`${selectedVideo.title} · ${movie.title} soundtrack`} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen /><p>Press play in the YouTube player to hear this movie’s music. <a href={`https://www.youtube.com/watch?v=${selectedVideo.id}`} target="_blank" rel="noreferrer">Open on YouTube ↗</a></p></div>}
    {selectedTrack && <div className="movie-music-player">
      {tracks.length > 1 && <div className="movie-track-list">{tracks.map(track => <button key={track.id} type="button" className={track.id === selectedTrackId ? 'movie-track is-selected' : 'movie-track'} onClick={() => setSelectedTrackId(track.id)} aria-pressed={track.id === selectedTrackId}>
        <span>{track.title}<small>{track.artist} · {track.album}</small></span>{track.coverUrl && <img src={track.coverUrl} alt="" loading="lazy" />}
      </button>)}</div>}
      <p className="movie-track-current">{selectedTrack.title} · {selectedTrack.artist} · {selectedTrack.album}</p>
      <div className="movie-audio-row"><audio key={`${movie.id}-${selectedTrack.id}`} ref={audioRef} controls preload="none" src={selectedTrack.previewUrl}>Your browser does not support audio playback.</audio>
        <a href={selectedTrack.trackUrl} target="_blank" rel="noreferrer">Deezer track ↗</a></div>
      <p className="movie-music-credit">Track preview via Deezer · <a href={soundtrackSearch} target="_blank" rel="noreferrer">Find other music from this movie ↗</a></p>
    </div>}
  </section>
}

function LiveAuction({ room, player, socket, error, setError, notice }) {
  const [now, setNow] = useState(Date.now())
  const [bidLakhs, setBidLakhs] = useState('')
  const [showUpcoming, setShowUpcoming] = useState(false)
  const auction = room.currentAuction
  useAuctionSounds(room, auction, player, now)
  const clock = useRef({ end: 0, total: 1 })
  if (auction && clock.current.end !== auction.endsAt) clock.current = { end: auction.endsAt, total: Math.max(1, auction.endsAt - Date.now()) }
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 200)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    if (!auction) return
    const minimum = auction.highestBidderId ? auction.highestBid + room.minimumBidIncrement : auction.highestBid
    setBidLakhs(String(Math.ceil(minimum / 100000)))
  }, [auction?.id, auction?.highestBid, auction?.highestBidderId, room.minimumBidIncrement])
  useEffect(() => setShowUpcoming(false), [auction?.id])
  if (!auction) return <main className="auth-page"><p className="lead">Moving to the next movie…</p></main>
  const me = room.players.find(person => person.playerId === player.id)
  const remainingSlots = Math.max(0, room.moviesPerPlayer - (me?.collectionCount || 0))
  const maxBid = Math.max(0, (me?.remainingBudget || 0) - Math.max(0, remainingSlots - 1) * room.startingMovieBid)
  const minimum = auction.highestBidderId ? auction.highestBid + room.minimumBidIncrement : auction.highestBid
  const movieSourceUrl = auction.movie.catalogSourceId
    ? auction.movie.catalogSource === 'TMDB'
      ? `https://www.themoviedb.org/movie/${auction.movie.catalogSourceId}`
      : auction.movie.catalogSource === 'OMDb'
        ? `https://www.imdb.com/title/${auction.movie.imdbId || auction.movie.catalogSourceId}/`
        : `https://www.wikidata.org/wiki/${auction.movie.catalogSourceId}`
    : 'https://www.wikidata.org'
  const passed = auction.passedPlayerIds.includes(player.id)
  const isLeader = auction.highestBidderId === player.id
  const seconds = Math.max(0, Math.ceil((auction.endsAt - now) / 1000))
  const upcomingMovies = room.movies
    .filter(movie => movie.status === 'AVAILABLE')
    .sort((left, right) => (left.auctionCount || 0) - (right.auctionCount || 0))
    .slice(0, 6)
  function submitBid(event) {
    event.preventDefault(); setError('')
    socket?.emit('place_bid', { roomCode:room.roomCode, playerId:player.id, amount:Math.round(Number(bidLakhs) * 100000) })
  }
  function pass() { setError(''); socket?.emit('pass_auction', { roomCode:room.roomCode, playerId:player.id }) }
  return <main className="dashboard-page auction-page">
    <nav className="nav dash-nav"><Link className="brand" to="/dashboard"><span className="brand-mark">C</span>CINEAUCTION</Link><span className="player-greeting">{room.roomName}</span><SoundToggle /></nav>
    <section className="auction-content">
      <div className="eyebrow"><span className="live-dot"/> LIVE AUCTION · LOT IN PROGRESS</div>
      <header className="auction-film-heading">
        <div className="auction-film-title">
          <div className="auction-film-badges"><span>{cinemaCategoryForLanguage(auction.movie.language)}</span><span>{auction.movie.language}</span></div>
          <h1>{auction.movie.title}</h1>
        </div>
        <div className={`auction-clock${seconds <= 3 ? ' urgent' : ''}`} role="timer" style={{ '--left': Math.max(0, Math.min(1, (auction.endsAt - now) / clock.current.total)) }}><span>SEC</span><strong>{seconds}</strong></div>
      </header>
      {notice && <div className="auction-notice">{notice}</div>}
      {error && <div className="form-message" role="alert">{error}</div>}

      <section className="auction-live-card">
        <div className="auction-film-stats">
          <div><span>RELEASE YEAR</span><strong>{auction.movie.releaseYear}</strong></div>
          <div><span>CINEMA</span><strong>{cinemaCategoryForLanguage(auction.movie.language)}</strong></div>
          <div><span>LANGUAGE</span><strong>{auction.movie.language}</strong></div>
          <div><span>GENRE</span><strong>{auction.movie.genres || '—'}</strong></div>
        </div>
        <div className="auction-bid-summary">
          <div className="auction-current-bid"><span className="eyebrow">CURRENT BID</span><strong>{formatCrores(auction.highestBid)}</strong></div>
          <div className="auction-leader">
            <span className="auction-leader-avatar">{auction.highestBidderName?.slice(0, 1).toUpperCase() || 'C'}</span>
            <div><span>{auction.highestBidderName ? 'CURRENT LEADER' : 'OPENING LOT'}</span><strong>{auction.highestBidderName || 'Waiting for first bid'}</strong></div>
          </div>
        </div>
        <div className="auction-film-details">
          <div className="auction-poster-frame"><MovieArtwork key={auction.movie.id} movie={auction.movie} sourceUrl={movieSourceUrl} /></div>
          <div className="auction-film-copy">
            <p className="auction-overview">{auction.movie.overview || 'No overview was provided for this movie.'}</p>
            <div className="auction-player-facts">
              <span>Your budget <b>{formatINR(me?.remainingBudget || 0)}</b></span>
              <span>Collection <b>{me?.collectionCount || 0} / {room.moviesPerPlayer}</b></span>
              <span>Reserved <b>{formatINR(Math.max(0, remainingSlots - 1) * room.startingMovieBid)}</b></span>
            </div>
            
          </div>
        </div>
        <button className="auction-pass-link" onClick={pass} disabled={passed || isLeader || remainingSlots === 0}>{passed ? 'Passed on this movie' : isLeader ? 'You are leading this lot' : 'Pass on this movie'}</button>
      </section>

      <div className="auction-bid-dock">
        {showUpcoming && <aside className="upcoming-movies-panel" aria-label="Upcoming movies">
          <div className="upcoming-panel-heading"><span>UP NEXT</span><strong>{upcomingMovies.length ? `${upcomingMovies.length} upcoming lots` : 'No more lots'}</strong></div>
          {upcomingMovies.length ? upcomingMovies.map((movie, index) => <div className={`upcoming-movie-row${index === 0 ? ' is-next' : ''}`} key={movie.id}>
            <span className="upcoming-number">{String(index + 1).padStart(2, '0')}</span>
            <span className="upcoming-movie-info"><strong>{movie.title}</strong><small>{movie.releaseYear} · {cinemaCategoryForLanguage(movie.language)} · {movie.language}</small></span>
            {index === 0 && <b className="up-next-tag">NEXT</b>}
          </div>) : <p className="empty-lots">The current movie is the final available lot.</p>}
        </aside>}
        <form className="auction-bid-form" onSubmit={submitBid}>
          <label className="auction-bid-entry">YOUR BID · ₹ LAKH<input type="number" min={minimum / 100000} max={maxBid / 100000} step="1" value={bidLakhs} onChange={event => setBidLakhs(event.target.value)} disabled={passed || isLeader || remainingSlots === 0} /></label>
          <button className="auction-submit-button" disabled={passed || isLeader || remainingSlots === 0}><span>PLACE BID</span><strong>{formatCrores(Number(bidLakhs) * 100000)}</strong></button>
          <button className="upcoming-menu-button" type="button" aria-label="Show upcoming movies" aria-expanded={showUpcoming} onClick={() => setShowUpcoming(open => !open)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" /></svg>
            <span className="sr-only">{showUpcoming ? 'Hide' : 'Show'} upcoming movies</span>
          </button>
          <p className="auction-bid-limits">Minimum {formatINR(minimum)} · max {formatINR(maxBid)}</p>
        </form>
      </div>

      <section className="auction-players"><div className="eyebrow">PLAYERS IN THIS ROOM</div><div className="auction-player-list">{room.players.map(person => <div className="auction-player" key={person.playerId}><span>{person.username}{person.playerId === room.adminPlayerId && ' · HOST'}</span><b>{formatINR(person.remainingBudget)}</b><small>{person.collectionCount} / {room.moviesPerPlayer} movies{auction.passedPlayerIds.includes(person.playerId) ? ' · PASSED' : ''}</small></div>)}</div></section>
    </section>
  </main>
}

function FinishedGame({ room }) {
  const winners = room.leaderboard.filter(player => player.isWinner)
  const headline = !room.ratingsComplete
    ? 'No winner can be declared.'
    : winners.length > 1
      ? winners.map(player => player.username).join(' and ') + ' share the victory.'
      : (winners[0]?.username || 'The winner') + ' takes the crown.'
  return <main className="dashboard-page"><section className="finished-content">
    <div className="eyebrow">AUCTION COMPLETE</div><h1>{headline}</h1>
    <p className="lead">{room.ratingsComplete
      ? 'The winner is decided by total IMDb rating. Ties break by lower spend, then the highest single movie rating.'
      : 'At least one collected movie has no listed IMDb score. CineAuction shows the available points but does not declare an unfair winner.'}</p>
    <div className="result-list">{room.leaderboard.map(player => <article key={player.playerId}>
      <strong>{player.rank ? '#' + player.rank + ' · ' : ''}{player.username}</strong>
      <span>{room.ratingsComplete ? formatRating(player.totalRating) + ' IMDb points' : player.ratedMovieCount + '/' + player.collectionCount + ' rated · ' + formatRating(player.totalRating) + ' points known'}</span>
      <span>Spent {formatINR(player.totalSpent)}</span>
      <span>Top film {formatRating(player.highestMovieRating)}</span>
    </article>)}</div>
    <section className="final-collections"><div className="eyebrow">FINAL COLLECTIONS</div>{room.players.map(player => {
      const movies = room.collections.filter(movie => movie.playerId === player.playerId)
      return <article className="final-player-collection" key={player.playerId}>
        <h2>{player.username} · {formatRating(player.totalRating)} total</h2>
        <div className="final-movie-list">{movies.map(movie => <div className="final-movie" key={movie.movieId}>
          <span>{movie.title} <small>{movie.releaseYear} · {movie.language} · Paid {formatINR(movie.purchasePrice)}</small></span>
          <strong>{movie.ratingSnapshot == null ? 'Not rated' : formatRating(movie.ratingSnapshot) + ' / 10'}</strong>
          {movie.imdbId && <a href={'https://www.imdb.com/title/' + movie.imdbId + '/'} target="_blank" rel="noreferrer">IMDb ↗</a>}
        </div>)}</div>
      </article>
    })}</section>
    <Link className="button" to="/dashboard">Back to lobby <span>↗</span></Link>
  </section></main>
}
function WaitingRoom() {
  const { roomCode = '' } = useParams(); const { player } = useSession(); const [room, setRoom] = useState(null); const [error, setError] = useState(''); const [notice, setNotice] = useState(''); const [copied, setCopied] = useState(false); const navigate = useNavigate(); const socketRef = useRef(null)
  useEffect(() => {
    if (!player) return
    let active = true; const socket = io(SOCKET); socketRef.current = socket
    request(`/api/rooms/${encodeURIComponent(roomCode)}?playerId=${encodeURIComponent(player.id)}`)
      .then(data => { if (active) { setRoom(data); socket.emit('join_room', { roomCode, playerId:player.id }) } })
      .catch(err => { if (active) setError(err.message) })
    socket.on('room_updated', data => { if (active && data) setRoom(data) }); socket.on('error_message', data => { if (active) setError(data.message) })
    socket.on('auction_won', data => { if (active) setNotice(`${data.movieTitle} sold for ${formatINR(data.amount)}.`) })
    socket.on('auction_unsold', data => { if (active) setNotice(`${data.movieTitle} went unsold and returned to the pool.`) })
    return () => { active = false; socket.disconnect(); socketRef.current = null }
  }, [roomCode, player?.id])
  if (!player) return <Navigate to="/play" replace />
  if (error && !room) return <main className="auth-page"><section className="auth-card"><div className="form-message">{error}</div><Link className="button" to="/dashboard">Back to player lobby</Link></section></main>
  if (!room) return <main className="auth-page"><p className="lead">Opening your screening room…</p></main>
  const panel = <AdminPanel room={room} player={player} socket={socketRef.current} />
  if (room.status === 'IN_PROGRESS') return <><><LiveAuction room={room} player={player} socket={socketRef.current} error={error} setError={setError} notice={notice} /><Extras room={room} player={player} /></>{panel}</>
  if (room.status === 'FINISHED') return <><><Winner room={room} /><Extras room={room} player={player} /></>{panel}</>
  const isAdmin = room.adminPlayerId === player.id; const me = room.players.find(person => person.playerId === player.id); const readyCount = room.players.filter(person => person.ready).length
  const availableLots = room.movies.filter(movie => movie.status === 'AVAILABLE').length
  const requiredLots = room.players.length * room.moviesPerPlayer
  const canStart = room.players.length >= 2 && readyCount === room.players.length && availableLots >= requiredLots
  async function copyCode() { try { await navigator.clipboard.writeText(room.roomCode); setCopied(true); setTimeout(() => setCopied(false), 1800) } catch { setError('Could not copy automatically. Select the code and copy it.') } }
  function toggleReady() { socketRef.current?.emit('player_ready', { roomCode, playerId:player.id, ready:!me?.ready }) }
  function startAuction() { setError(''); socketRef.current?.emit('start_auction', { roomCode, playerId:player.id }) }
  return <><main className="dashboard-page"><nav className="nav dash-nav"><Link className="brand" to="/dashboard"><span className="brand-mark">C</span>CINEAUCTION</Link><div className="nav-links"><span className="player-greeting">{player.name}</span><button className="quiet-button" onClick={() => navigate('/dashboard')}>Leave room</button></div></nav><section className="lobby-content"><div className="lobby-heading"><div><div className="eyebrow"><span className="live-dot"/> WAITING ROOM · {room.status}</div><h1>{room.roomName}</h1></div><div className="code-card"><span>ROOM CODE</span><strong>{room.roomCode}</strong><button onClick={copyCode}>{copied ? 'Copied!' : 'Copy invite code'}</button></div></div>{error && <div className="form-message" role="alert">{error}</div>}<div className="lobby-grid"><section className="lobby-box"><div className="lobby-box-head"><h2>Players</h2><span>{room.players.length} / {room.maxPlayers}</span></div>{room.players.map(person => <div className="player-row" key={person.playerId}><span className="player-avatar">{person.username.slice(0,1).toUpperCase()}</span><span className="player-name">{person.username}{person.playerId === room.adminPlayerId && <small>HOST</small>}</span><span className={person.ready ? 'ready-state is-ready' : 'ready-state'}>{person.ready ? 'READY' : 'NOT READY'}</span></div>)}{room.players.length < 2 && <p className="field-hint">Share the room code and wait for at least one more player.</p>}</section><aside className="lobby-box settings-box"><div className="eyebrow">ROOM SETTINGS</div><div className="setting-line"><span>Cinema categories</span><b>{(room.languages || [room.language]).map(cinemaCategoryForLanguage).join(', ')}</b></div><div className="setting-line"><span>Release years</span><b>{room.releaseYearFrom}–{room.releaseYearTo}</b></div><div className="setting-line"><span>Player budget</span><b>{formatINR(room.startingBudget)}</b></div><div className="setting-line"><span>Opening bid per movie</span><b>{formatINR(room.startingMovieBid)}</b></div><div className="setting-line"><span>Collection</span><b>{room.moviesPerPlayer} movies each</b></div><div className="setting-line"><span>Auction timer</span><b>{room.auctionTimer}s</b></div><div className="setting-line"><span>Minimum bid increment</span><b>{formatINR(room.minimumBidIncrement)}</b></div><div className="ready-actions"><button className="secondary-button" onClick={toggleReady}>{me?.ready ? 'Set not ready' : 'I’m ready'}</button>{isAdmin && <button className="button" onClick={startAuction} disabled={!canStart}>Start auction <span>↗</span></button>}</div><p className="field-hint">{isAdmin ? `${readyCount}/${room.players.length} ready · ${availableLots}/${requiredLots} available movie lots.` : 'The host can start when everyone is ready and the movie pool is full.'}</p></aside><MovieCatalog room={room} /></div><p className="preview-note">Local playtest · Guest identities are for development only. Movie titles are grouped by cinema category and year; OMDb details and posters load when OMDB_API_KEY is set.</p></section></main>{panel}</>
}
function Protected({ children }) { return useSession().player ? children : <Navigate to="/play" replace /> }
function AppRoutes() { return <Routes><Route path="/" element={<Home/>}/><Route path="/credits" element={<Credits/>}/><Route path="/play" element={<EntryPage/>}/><Route path="/login" element={<Navigate to="/play" replace/>}/><Route path="/signup" element={<Navigate to="/play" replace/>}/><Route path="/dashboard" element={<Protected><Dashboard/></Protected>}/><Route path="/rooms/new" element={<Protected><CreateRoom/></Protected>}/><Route path="/rooms/join" element={<Protected><JoinRoom/></Protected>}/><Route path="/rooms/:roomCode" element={<Protected><WaitingRoom/></Protected>}/><Route path="*" element={<Navigate to="/" replace/>}/></Routes> }
export default function App() { return <SessionProvider><AppRoutes/></SessionProvider> }

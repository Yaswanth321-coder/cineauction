import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useParams } from 'react-router-dom'
import { io } from 'socket.io-client'
import QRCode from 'qrcode'
import { HEROES } from './heroes.js'
import './features.css'

// Invite links: /?join=CODE joins as a player, /?watch=CODE watches only.
const params = new URLSearchParams(window.location.search)
if (params.get('watch')) history.replaceState(null, '', `/watch/${params.get('watch').toUpperCase().slice(0, 6)}`)
else if (params.get('join')) {
  sessionStorage.setItem('ca-invite', params.get('join').toUpperCase().slice(0, 6))
  let known = false
  try { known = Boolean(JSON.parse(localStorage.getItem('cinebid-player'))?.id) } catch {}
  history.replaceState(null, '', known ? '/rooms/join' : '/play')
}

const API = import.meta.env.VITE_API_URL || (import.meta.env.PROD ? window.location.origin : `http://${window.location.hostname}:3001`)
const money = value => value >= 1e7 ? `₹${+(value / 1e7).toFixed(2)} crore` : `₹${+(value / 1e5).toFixed(2)} lakh`
const ICONS = ['🦊', '🐯', '🐼', '🦁', '🐸', '🐙', '🦄', '🐧', '🦉', '🐺']
const COLORS = ['#e63946', '#f4a261', '#2a9d8f', '#4cc9f0', '#9b5de5', '#f15bb5', '#80b918', '#ffbe0b']

export function Avatar({ id = '', size = 24 }) {
  let hash = 2166136261
  for (const char of String(id)) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0
  return <span className="fx-avatar" style={{ background: COLORS[hash % COLORS.length], width: size, height: size, fontSize: size * .6 }} aria-hidden="true">{ICONS[(hash >>> 7) % ICONS.length]}</span>
}

// Finds a spot in the game screen (top bar, bid bar) to place buttons in.
export function useSlot(id) {
  const [slot, setSlot] = useState(null)
  useEffect(() => {
    const look = () => setSlot(old => { const found = document.getElementById(id); return found === old ? old : found })
    look()
    const timer = setInterval(look, 400)
    return () => clearInterval(timer)
  }, [id])
  return slot
}
export function Slot({ id, children }) {
  const slot = useSlot(id)
  return slot ? createPortal(children, slot) : null
}

export function HeroPicker() {
  return <details className="hero-picker"><summary>🎬 Choose heroes (optional)</summary>
    <p>Only films starring the ticked heroes are used. Leave all empty to use every film. Needs the movie catalog (TMDB).</p>
    {Object.entries(HEROES).map(([group, names]) => <fieldset key={group}><legend>{group}</legend>
      {names.map(name => <label key={name} className="hero-chip"><input type="checkbox" name="heroes" value={name} /> {name}</label>)}</fieldset>)}
  </details>
}

export function CustomList() {
  return <details className="hero-picker"><summary>📝 Use my own movie list (optional)</summary>
    <p>One title per line. Add the year in brackets if you know it, like <b>Baahubali (2015)</b>. When this list is filled, the industries, years and heroes above are ignored. Add at least players × movies each titles.</p>
    <textarea name="customTitles" rows="8" maxLength="4000" placeholder={'Baahubali (2015)\nRRR\nInception'} />
  </details>
}

export function Features({ room, player, socket, host }) {
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState('bids')
  const [chat, setChat] = useState([])
  const live = room.status === 'IN_PROGRESS'
  const send = (event, extra) => socket?.emit(event, { roomCode: room.roomCode, playerId: player.id, ...extra })

  useEffect(() => {
    if (!socket) return
    const onChat = message => setChat(old => [...old.slice(-29), message])
    const onRematch = async ({ newCode }) => {
      if (host) return
      try {
        await fetch(`${API}/api/rooms/${newCode}/join`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ playerId: player.id, username: player.name }) })
        window.location.assign(`/rooms/${newCode}`)
      } catch {}
    }
    socket.on('chat_message', onChat)
    socket.on('rematch', onRematch)
    return () => { socket.off('chat_message', onChat); socket.off('rematch', onRematch) }
  }, [socket, host, player.id])

  // Host shortcut: press P to pause or resume.
  useEffect(() => {
    if (!host || !live) return
    const onKey = event => {
      if (/^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName) || event.ctrlKey || event.metaKey || event.altKey) return
      if (event.key.toLowerCase() === 'p') { event.preventDefault(); send('toggle_pause') }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [host, live, socket, room.roomCode])

  if (room.status === 'LOBBY') return <Invite room={room} />
  if (room.status === 'FINISHED') return <Finale room={room} player={player} host={host} send={send} />
  if (!live) return null

  const players = [...room.players].sort((a, b) => b.remainingBudget - a.remainingBudget)
  const leaders = [...(room.leaderboard || [])].sort((a, b) => (b.totalRating || 0) - (a.totalRating || 0))
  const lead = leaders[0]
  const menu = <button type="button" className="fx-open" aria-expanded={open} onClick={() => setOpen(!open)}>☰ Menu</button>
  return <>
    <Slot id="ca-banner-slot"><div className="fx-banner">{lead && lead.totalRating > 0
      ? <><span>🏆 Leading</span><Avatar id={lead.playerId} /><b>{lead.username}</b><span>{Number(lead.totalRating).toFixed(1)} IMDb points</span></>
      : <span>🏆 No movies bought yet. The leader appears after the first sale.</span>}</div></Slot>
    <Slot id="ca-bid-slot">{menu}</Slot>
    {open && <aside className="fx-panel">
      <div className="fx-tabs">{['bids', 'scores', 'chat', ...(host ? ['host'] : [])].map(name => <button type="button" key={name} className={tab === name ? 'on' : ''} onClick={() => setTab(name)}>{name}</button>)}
        <button type="button" onClick={() => setOpen(false)} aria-label="Close menu">✕</button></div>
      {tab === 'bids' && <ul>{room.bidHistory?.length ? room.bidHistory.map((bid, i) => <li key={i}><Avatar id={bid.playerId} /> <b>{bid.username || 'Player'}</b> {money(bid.amount)}</li>) : <li>No bids yet.</li>}</ul>}
      {tab === 'scores' && <ul>{players.map(p => <li key={p.playerId} className={p.playerId === player.id ? 'me' : ''}><Avatar id={p.playerId} /> <b>{p.username}</b> {money(p.remainingBudget)} left · {p.collectionCount}/{room.moviesPerPlayer} movies</li>)}</ul>}
      {tab === 'chat' && <Chat chat={chat} send={send} />}
      {tab === 'host' && <div className="fx-host">
        <button type="button" onClick={() => send('skip_movie')}>⏭ Skip this movie</button>
        <label>Bid timer <select defaultValue={room.auctionTimer} onChange={event => send('set_timer', { seconds: Number(event.target.value) })}><option value="5">5 seconds</option><option value="10">10 seconds</option></select></label>
        <small>Shortcut: press <kbd>P</kbd> to pause or resume.</small></div>}
    </aside>}
  </>
}

function Chat({ chat, send }) {
  const [text, setText] = useState('')
  const end = useRef(null)
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }) }, [chat.length])
  return <div className="fx-chat"><ul>{chat.filter(m => m.text).map(m => <li key={m.id}><Avatar id={m.playerId} /> <b>{m.username}</b> {m.text}</li>)}<li ref={end} /></ul>
    <form onSubmit={event => { event.preventDefault(); if (text.trim()) send('chat', { text }); setText('') }}>
      <input value={text} maxLength="140" placeholder="Say something…" onChange={event => setText(event.target.value)} /><button type="submit">Send</button></form></div>
}

function Invite({ room }) {
  const [shown, setShown] = useState(false)
  const [watch, setWatch] = useState(false)
  const [qr, setQr] = useState('')
  const link = `${window.location.origin}/?${watch ? 'watch' : 'join'}=${room.roomCode}`
  useEffect(() => { if (shown) QRCode.toDataURL(link, { margin: 1, width: 240 }).then(setQr) }, [shown, link])
  async function share() { if (navigator.share) try { await navigator.share({ title: 'CineAuction room', url: link }) } catch {} else navigator.clipboard?.writeText(link) }
  return <>
    <button type="button" className="fx-invite-button" onClick={() => setShown(true)}>📲 Invite</button>
    {shown && <div className="fx-modal" onClick={() => setShown(false)}><div onClick={event => event.stopPropagation()}>
      <h2>Invite friends</h2>
      <div className="fx-tabs"><button type="button" className={!watch ? 'on' : ''} onClick={() => setWatch(false)}>Play</button><button type="button" className={watch ? 'on' : ''} onClick={() => setWatch(true)}>👀 Watch only</button></div>
      <p>Scan the code or share the link. Room code: <b>{room.roomCode}</b></p>
      {qr && <img src={qr} alt={`QR code for room ${room.roomCode}`} />}
      <input readOnly value={link} onFocus={event => event.target.select()} />
      <div><button type="button" onClick={share}>Share / copy link</button><button type="button" onClick={() => setShown(false)}>Close</button></div></div></div>}
  </>
}

export function Watch() {
  const { roomCode } = useParams()
  const [room, setRoom] = useState(null)
  const [error, setError] = useState('')
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const socket = io(API)
    socket.on('connect', () => socket.emit('watch_room', { roomCode }))
    socket.on('room_updated', setRoom)
    socket.on('error_message', data => setError(data.message))
    const timer = setInterval(() => setNow(Date.now()), 250)
    return () => { socket.disconnect(); clearInterval(timer) }
  }, [roomCode])
  const a = room?.currentAuction
  const leader = a && room.players.find(p => p.playerId === a.highestBidderId)
  const seconds = a ? Math.max(0, Math.ceil((a.endsAt - now) / 1000)) : 0
  const ranked = room ? [...room.players].sort((x, y) => (y.totalRating || 0) - (x.totalRating || 0)) : []
  return <main className="fx-watch">
    <header><Link to="/">← CineAuction</Link><b>👀 Watching {room?.roomName || roomCode}</b></header>
    {!room && <p>{error || 'Connecting…'}</p>}
    {room?.status === 'LOBBY' && <><h2>Waiting to start</h2><ul>{room.players.map(p => <li key={p.playerId}><Avatar id={p.playerId} size={32} /> {p.username}{p.ready ? ' · ready ✅' : ''}</li>)}</ul></>}
    {room?.status === 'IN_PROGRESS' && <>
      {a ? <section className="fx-lot">
        {a.movie.posterUrl && <img src={a.movie.posterUrl} alt="" />}
        <div><h2>{a.movie.title}</h2><p>{a.movie.releaseYear}</p>
          <p className="fx-big">{money(a.highestBid)}</p>
          <p>{leader ? <><Avatar id={leader.playerId} /> {leader.username} is leading</> : 'Waiting for the first bid'}</p>
          <p className="fx-big">{a.endsAt >= 8e15 ? '⏸ Paused' : `${seconds}s`}</p></div>
      </section> : <p>Next movie coming up…</p>}
      <h3>Recent bids</h3><ul>{room.bidHistory?.length ? room.bidHistory.map((bid, i) => <li key={i}><Avatar id={bid.playerId} /> <b>{bid.username}</b> {money(bid.amount)}</li>) : <li>No bids yet.</li>}</ul>
      <h3>Scores</h3><ul>{ranked.map(p => <li key={p.playerId}><Avatar id={p.playerId} /> <b>{p.username}</b> {money(p.remainingBudget)} left · {p.collectionCount}/{room.moviesPerPlayer} movies</li>)}</ul></>}
    {room?.status === 'FINISHED' && <><h2>Game over</h2><ul>{ranked.map((p, i) => <li key={p.playerId}>{['🥇', '🥈', '🥉'][i] || `#${i + 1}`} <Avatar id={p.playerId} /> <b>{p.username}</b> {Number(p.totalRating || 0).toFixed(1)} points</li>)}</ul></>}
    <p className="fx-note">You are watching only. Spectators can't bid.</p>
  </main>
}

function awardsFor(room) {
  const owned = room.collections, list = []
  const spender = [...room.players].sort((a, b) => b.totalSpent - a.totalSpent)[0]
  if (spender?.totalSpent > 0) list.push(['💸 Biggest spender', `${spender.username} spent ${money(spender.totalSpent)}`])
  const rated = owned.filter(m => m.ratingSnapshot != null && m.purchasePrice > 0)
  const name = id => room.players.find(p => p.playerId === id)?.username
  const bargain = [...rated].sort((a, b) => b.ratingSnapshot / b.purchasePrice - a.ratingSnapshot / a.purchasePrice)[0]
  if (bargain) list.push(['🏷️ Bargain hunter', `${name(bargain.playerId)} got ${bargain.title} (★${bargain.ratingSnapshot}) for ${money(bargain.purchasePrice)}`])
  const best = [...rated].sort((a, b) => b.ratingSnapshot - a.ratingSnapshot || a.purchasePrice - b.purchasePrice)[0]
  if (best) list.push(['🎯 Best find', `${name(best.playerId)} owns ${best.title}, rated ★${best.ratingSnapshot}`])
  return list
}

function loadImage(url) {
  return new Promise(resolve => { const image = new Image(); image.crossOrigin = 'anonymous'; image.onload = () => resolve(image); image.onerror = () => resolve(null); image.src = url })
}

async function makeCard(room, winner) {
  const canvas = document.createElement('canvas'); canvas.width = 1080; canvas.height = 1350
  const c = canvas.getContext('2d')
  const bg = c.createLinearGradient(0, 0, 0, 1350); bg.addColorStop(0, '#5a0a10'); bg.addColorStop(1, '#0c0909')
  c.fillStyle = bg; c.fillRect(0, 0, 1080, 1350); c.textAlign = 'center'
  c.fillStyle = '#fff'; c.font = '900 56px Inter, Arial'; c.fillText('CINE', 440, 100); c.fillStyle = '#ee1c25'; c.fillText('AUCTION', 640, 100)
  c.font = '170px serif'; c.fillText('🏆', 540, 300)
  c.fillStyle = '#ffc531'; c.font = '800 96px Inter, Arial'; c.fillText(winner.username.slice(0, 16), 540, 430)
  c.fillStyle = '#fff'; c.font = '600 44px Inter, Arial'; c.fillText(`${Number(winner.totalRating).toFixed(1)} IMDb points · spent ${money(winner.totalSpent)}`, 540, 500)
  const movies = room.collections.filter(m => m.playerId === winner.playerId).slice(0, 10)
  const images = await Promise.all(movies.map(m => m.posterUrl ? loadImage(m.posterUrl) : null))
  movies.forEach((m, i) => {
    const x = 54 + (i % 5) * 200, y = 560 + Math.floor(i / 5) * 360
    if (images[i]) c.drawImage(images[i], x, y, 188, 282)
    else { c.fillStyle = '#241214'; c.fillRect(x, y, 188, 282); c.fillStyle = '#fff'; c.font = '600 24px Inter, Arial'; c.fillText(m.title.slice(0, 14), x + 94, y + 145) }
    c.fillStyle = '#ffc531'; c.font = '700 26px Inter, Arial'; c.fillText(m.ratingSnapshot == null ? 'Not rated' : `★ ${Number(m.ratingSnapshot).toFixed(1)}`, x + 94, y + 322)
  })
  c.fillStyle = '#bbb'; c.font = '500 30px Inter, Arial'; c.fillText(window.location.host, 540, 1300)
  return new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
}

function Finale({ room, player, host, send }) {
  const [card, setCard] = useState(null)
  const [busy, setBusy] = useState(false)
  const winners = room.ratingsComplete ? room.leaderboard.filter(p => p.isWinner) : []
  const subject = winners[0] || room.leaderboard.find(p => p.playerId === player.id) || room.leaderboard[0]
  async function create() { setBusy(true); const blob = await makeCard(room, subject); setCard({ blob, url: URL.createObjectURL(blob) }); setBusy(false) }
  async function share() {
    const file = new File([card.blob], 'cineauction.png', { type: 'image/png' })
    if (navigator.canShare?.({ files: [file] })) try { await navigator.share({ files: [file], title: 'My CineAuction collection' }) } catch {}
  }
  async function rematch() {
    setBusy(true)
    try {
      const settings = { roomName: room.roomName, languages: room.languages, releaseYearFrom: room.releaseYearFrom, releaseYearTo: room.releaseYearTo, startingBudget: room.startingBudget,
        startingMovieBid: room.startingMovieBid, moviesPerPlayer: room.moviesPerPlayer, auctionTimer: room.auctionTimer, minimumBidIncrement: room.minimumBidIncrement,
        maxPlayers: room.maxPlayers, visibility: room.visibility }
      const response = await fetch(`${API}/api/rooms`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ playerId: player.id, username: player.name, settings }) })
      const created = await response.json()
      if (!response.ok) throw new Error(created.error)
      send('rematch', { newCode: created.roomCode })
      window.location.assign(`/rooms/${created.roomCode}`)
    } catch (error) { alert(error.message || 'Could not start a rematch.'); setBusy(false) }
  }
  return <section className="fx-finale">
    <h2>Awards</h2>
    <ul>{awardsFor(room).map(([title, text]) => <li key={title}><b>{title}</b><span>{text}</span></li>)}</ul>
    <div className="fx-actions">
      <button type="button" disabled={busy} onClick={create}>🖼️ {card ? 'Redo' : 'Make'} share card</button>
      {host ? <button type="button" disabled={busy} onClick={rematch}>🔁 Rematch (same settings)</button> : <small>The host can start a rematch.</small>}
    </div>
    {card && <div className="fx-card"><img src={card.url} alt="Share card" /><a download="cineauction.png" href={card.url}>⬇ Save image</a><button type="button" onClick={share}>Share</button></div>}
  </section>
}

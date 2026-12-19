import { useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { HEROES } from './heroes.js'
import './features.css'

// An invite link (/?join=CODE) is remembered until the player has entered a name.
const invited = new URLSearchParams(window.location.search).get('join')
if (invited) {
  sessionStorage.setItem('ca-invite', invited.toUpperCase().slice(0, 6))
  let known = false
  try { known = Boolean(JSON.parse(localStorage.getItem('cinebid-player'))?.id) } catch {}
  history.replaceState(null, '', known ? '/rooms/join' : '/play')
}

const API = import.meta.env.VITE_API_URL || (import.meta.env.PROD ? window.location.origin : `http://${window.location.hostname}:3001`)
const money = value => value >= 1e7 ? `₹${+(value / 1e7).toFixed(2)} crore` : `₹${+(value / 1e5).toFixed(2)} lakh`
const EMOJIS = ['🔥', '😂', '😮', '👏', '💸']

export function HeroPicker() {
  return <details className="hero-picker"><summary>🎬 Choose heroes (optional)</summary>
    <p>Only films starring the ticked heroes are used. Leave all empty to use every film. Needs the movie catalog (TMDB).</p>
    {Object.entries(HEROES).map(([group, names]) => <fieldset key={group}><legend>{group}</legend>
      {names.map(name => <label key={name} className="hero-chip"><input type="checkbox" name="heroes" value={name} /> {name}</label>)}</fieldset>)}
  </details>
}

export function Features({ room, player, socket, host }) {
  const [open, setOpen] = useState(window.innerWidth >= 1280)
  const [tab, setTab] = useState('bids')
  const [chat, setChat] = useState([])
  const [floats, setFloats] = useState([])
  const live = room.status === 'IN_PROGRESS'
  const send = (event, extra) => socket?.emit(event, { roomCode: room.roomCode, playerId: player.id, ...extra })

  useEffect(() => {
    if (!socket) return
    const onChat = message => {
      setChat(old => [...old.slice(-29), message])
      if (message.emoji) {
        setFloats(old => [...old, { id: message.id, emoji: message.emoji, name: message.username, left: 10 + Math.random() * 80 }])
        setTimeout(() => setFloats(old => old.filter(item => item.id !== message.id)), 2600)
      }
    }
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
  return <>
    <div className="fx-floats" aria-hidden="true">{floats.map(item => <span key={item.id} style={{ left: `${item.left}%` }}>{item.emoji}<small>{item.name}</small></span>)}</div>
    <div className="fx-dock">{EMOJIS.map(emoji => <button type="button" key={emoji} aria-label={`React ${emoji}`} onClick={() => send('chat', { emoji })}>{emoji}</button>)}
      <button type="button" className="fx-open" onClick={() => setOpen(!open)}>{open ? '✕ Close' : '📋 Bids · Scores · Chat'}</button></div>
    {open && <aside className="fx-panel">
      <div className="fx-tabs">{['bids', 'scores', 'chat', ...(host ? ['host'] : [])].map(name => <button type="button" key={name} className={tab === name ? 'on' : ''} onClick={() => setTab(name)}>{name}</button>)}</div>
      {tab === 'bids' && <ul>{room.bidHistory?.length ? room.bidHistory.map((bid, i) => <li key={i}><b>{bid.username || 'Player'}</b> {money(bid.amount)}</li>) : <li>No bids yet.</li>}</ul>}
      {tab === 'scores' && <ul>{players.map(p => <li key={p.playerId} className={p.playerId === player.id ? 'me' : ''}><b>{p.username}</b> {money(p.remainingBudget)} left · {p.collectionCount}/{room.moviesPerPlayer} movies</li>)}</ul>}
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
  return <div className="fx-chat"><ul>{chat.filter(m => m.text).map(m => <li key={m.id}><b>{m.username}</b> {m.text}</li>)}<li ref={end} /></ul>
    <form onSubmit={event => { event.preventDefault(); if (text.trim()) send('chat', { text }); setText('') }}>
      <input value={text} maxLength="140" placeholder="Say something…" onChange={event => setText(event.target.value)} /><button type="submit">Send</button></form></div>
}

function Invite({ room }) {
  const [shown, setShown] = useState(false)
  const [qr, setQr] = useState('')
  const link = `${window.location.origin}/?join=${room.roomCode}`
  useEffect(() => { if (shown) QRCode.toDataURL(link, { margin: 1, width: 240 }).then(setQr) }, [shown, link])
  async function share() { if (navigator.share) try { await navigator.share({ title: 'Join my CineAuction room', url: link }) } catch {} else navigator.clipboard?.writeText(link) }
  return <>
    <button type="button" className="fx-invite-button" onClick={() => setShown(true)}>📲 Invite</button>
    {shown && <div className="fx-modal" onClick={() => setShown(false)}><div onClick={event => event.stopPropagation()}>
      <h2>Invite friends</h2><p>Scan this code or share the link. Room code: <b>{room.roomCode}</b></p>
      {qr && <img src={qr} alt={`QR code to join room ${room.roomCode}`} />}
      <input readOnly value={link} onFocus={event => event.target.select()} />
      <div><button type="button" onClick={share}>Share / copy link</button><button type="button" onClick={() => setShown(false)}>Close</button></div></div></div>}
  </>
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

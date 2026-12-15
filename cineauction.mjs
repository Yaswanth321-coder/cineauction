// Run from the cinebid folder: node cineauction.mjs
import { readFileSync, writeFileSync, existsSync } from 'node:fs'

const F = { app: 'client/src/App.jsx', css: 'client/src/game.css', srv: 'server/src/index.js', db: 'server/src/database.js' }
const read = f => readFileSync(f, 'utf8').replaceAll('\r\n', '\n')
let app = read(F.app), srv = read(F.srv), db = read(F.db), css = read(F.css)
if (app.includes('AdminPanel')) { console.log('Already installed.'); process.exit(0) }
function swap(text, find, make) {
  if (!(typeof find === 'string' ? text.includes(find) : find.test(text))) { console.log('Nothing changed. Code differs at:', String(find)); process.exit(1) }
  return text.replace(find, make)
}

// Screens
const start = app.indexOf('return <', app.indexOf('function startAuction()'))
const end = app.indexOf('\n}', start)
if (start < 0 || end < 0) { console.log('Nothing changed: lobby screen not found.'); process.exit(1) }
app = app.slice(0, start) + 'return <>' + app.slice(start + 7, end) + '{panel}</>' + app.slice(end)
app = swap(app, /^(\s*)(if \(room\.status === 'IN_PROGRESS'\) return )(.*)$/m, (m, s, a, x) => `${s}const panel = <AdminPanel room={room} player={player} socket={socketRef.current} />\n${s}${a}<>${x}{panel}</>`)
app = swap(app, /^(\s*if \(room\.status === 'FINISHED'\) return )(.*)$/m, (m, a, x) => `${a}<>${x}{panel}</>`)
app = "import { AdminPanel } from './admin.jsx'\n" + app.replaceAll('CINEBID', 'CINEAUCTION').replaceAll('CineBid', 'CineAuction')

// Server: pause, resume, kick
srv = swap(srv, 'function scheduleAuction(roomCode, auctionId, endsAt) {\n  clearTimeout(auctionTimers.get(roomCode))\n', m => m + '  if (endsAt >= PAUSED) return\n')
srv = swap(srv, 'function scheduleAuction', m => 'const PAUSED = 8e15 // a paused auction stores PAUSED + time left\n' + m)
srv = srv.replaceAll('!auction || auction.ends_at <= Date.now()', '!auction || auction.ends_at >= 8e15 || auction.ends_at <= Date.now()')
srv = swap(srv, "  socket.on('place_bid'", m => `  socket.on('toggle_pause', ({ roomCode, playerId } = {}) => {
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

` + m)
db += `
db.exec(\`CREATE TABLE IF NOT EXISTS kicked_players (room_code TEXT, player_id TEXT, PRIMARY KEY (room_code, player_id));
CREATE TRIGGER IF NOT EXISTS block_kicked BEFORE INSERT ON room_players
WHEN EXISTS (SELECT 1 FROM kicked_players k WHERE k.room_code = NEW.room_code AND k.player_id = NEW.player_id)
BEGIN SELECT RAISE(ABORT, 'You were removed from this room.'); END;\`)
`

// Theme
css += `
/* cineauction theme */
html body { --night:#0b0708; --panel:#171012; --edge:#3d2326; --gold:#ff3b3f; --btn:#dc1f26; --btntext:#fff; --shadow:#7c1015;
  background: radial-gradient(ellipse at 90% 30%, #5a0d12 0%, transparent 55%), var(--night) fixed; font-family: Inter, system-ui, sans-serif; }
body :is(h1, h2, .brand) { font-family: Inter, system-ui, sans-serif; font-weight: 800; letter-spacing: -.02em; }
body :is(.auth-card, .lobby-box, .auction-live-card, .auction-bid-dock, .movie-catalog-card, .code-card) { background: var(--panel); border-width: 1px; box-shadow: 0 10px 30px #0006; }
body :is(button:not(.quiet-button, .auction-pass-link), .primary-button) { background: var(--btn); color: var(--btntext); box-shadow: 0 4px 0 var(--shadow); }
body :is(input, select, .quiet-button, .auction-pass-link) { background: var(--panel); }
html body:has(.code-card), html body:has(.auction-live-card) { --night:#140c09; --panel:#22140f; --edge:#6e4a2a; --gold:#e8b566; --btn:#7a1c22; --btntext:#ffe6bd; --shadow:#420d11; }
body:has(.code-card) :is(h1, h2), body:has(.auction-live-card) :is(h1, h2) { font-family: Georgia, serif; color: #f4d9ad; }
html body:has(.room-form) { --panel:#fbf4e4; --edge:#c9a96a; --btn:#6e1a22; --btntext:#f2cf8a; --shadow:#3f0d12; --text:#221718; background: #fbf4e4; color: #221718; }
body:has(.room-form) :is(h1, h2) { font-family: Georgia, serif; color: #221718; }
body:has(.room-form) :is(label, legend, .help, .lead, p, small, a, .eyebrow, .field-hint, .brand, .language-chip) { color: #3b2a27; }
body:has(.room-form) .language-chip.selected { background: #f1dfb8; border-color: #6e1a22; }
body:has(.room-form) .presets button { background: #fffaf0; color: #221718; border: 1px solid #c9a96a; box-shadow: none; }
.paused-screen { position: fixed; inset: 0; z-index: 60; background: #000d; color: #fff; display: grid; place-content: center; justify-items: center; gap: 16px; text-align: center; padding: 20px; }
.paused-screen h2 { font-size: 3rem; color: #fff !important; margin: 0; }
.host-menu { position: fixed; left: 8px; top: 42%; z-index: 30; }
.host-menu > div { background: #1c1214; color: #fff; border: 1px solid #6e4a2a; border-radius: 12px; padding: 12px; margin-top: 6px; display: grid; gap: 8px; max-width: 80vw; }
body .host-menu button, body .paused-screen button { padding: 10px 14px; }
`

writeFileSync('client/src/admin.jsx', `import { useState } from 'react'

export function AdminPanel({ room, player, socket }) {
  const [open, setOpen] = useState(false)
  const host = room.adminPlayerId === player.id
  const live = room.status === 'IN_PROGRESS'
  const paused = live && room.currentAuction?.endsAt >= 8e15
  const send = (event, extra) => socket?.emit(event, { roomCode: room.roomCode, playerId: player.id, ...extra })

  if (!room.players.some(p => p.playerId === player.id)) return <div className="paused-screen">
    <h2>You were removed</h2><p>The host removed you from this room.</p><a href="/dashboard">Back to lobby</a></div>

  return <>
    {paused && <div className="paused-screen"><h2>⏸ Game paused</h2>
      {host ? <button type="button" onClick={() => send('toggle_pause')}>▶ Resume game</button> : <p>Waiting for the host to resume.</p>}</div>}
    {host && room.status !== 'FINISHED' && <div className="host-menu">
      <button type="button" onClick={() => setOpen(!open)}>⚙ Host</button>
      {open && <div>
        {live && <button type="button" onClick={() => { send('toggle_pause'); setOpen(false) }}>⏸ Pause game</button>}
        {room.players.filter(p => p.playerId !== player.id).map(p => <button type="button" key={p.playerId}
          onClick={event => { if (event.currentTarget.dataset.sure) send('kick_player', { targetId: p.playerId }); else { event.currentTarget.dataset.sure = 1; event.currentTarget.textContent = 'Tap again to remove ' + p.username } }}>Kick {p.username}</button>)}
      </div>}
    </div>}
  </>
}
`)
writeFileSync(F.app, app); writeFileSync(F.srv, srv); writeFileSync(F.db, db); writeFileSync(F.css, css)
if (existsSync('client/index.html')) writeFileSync('client/index.html', read('client/index.html').replaceAll('CineBid', 'CineAuction').replaceAll('CINEBID', 'CINEAUCTION'))
console.log('Done: new theme, CineAuction name, host pause and kick.')

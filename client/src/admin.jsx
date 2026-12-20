import { useState } from 'react'
import { Features, Slot } from './features.jsx'

export function AdminPanel({ room, player, socket }) {
  const [open, setOpen] = useState(false)
  const host = room.adminPlayerId === player.id
  const live = room.status === 'IN_PROGRESS'
  const paused = live && room.currentAuction?.endsAt >= 8e15
  const send = (event, extra) => socket?.emit(event, { roomCode: room.roomCode, playerId: player.id, ...extra })

  if (!room.players.some(p => p.playerId === player.id)) return <div className="paused-screen">
    <h2>You were removed</h2><p>The host removed you from this room.</p><a href="/dashboard">Back to lobby</a></div>

  const menu = <div className="host-menu">
    <button type="button" className="ca-top-button" onClick={() => setOpen(!open)}>⚙<span className="ca-lbl"> Host</span></button>
    {open && <div>
      {live && <button type="button" onClick={() => { send('toggle_pause'); setOpen(false) }}>⏸ Pause game</button>}
      {room.players.filter(p => p.playerId !== player.id).map(p => <button type="button" key={p.playerId}
        onClick={event => { if (event.currentTarget.dataset.sure) send('kick_player', { targetId: p.playerId }); else { event.currentTarget.dataset.sure = 1; event.currentTarget.textContent = 'Tap again to remove ' + p.username } }}>Kick {p.username}</button>)}
    </div>}
  </div>

  return <>
    <Features room={room} player={player} socket={socket} host={host} />
    {paused && <div className="paused-screen"><h2>⏸ Game paused</h2>
      {host ? <button type="button" onClick={() => send('toggle_pause')}>▶ Resume game</button> : <p>Waiting for the host to resume.</p>}</div>}
    {host && room.status !== 'FINISHED' && (live ? <Slot id="ca-top-slot">{menu}</Slot> : <div className="host-fixed">{menu}</div>)}
  </>
}

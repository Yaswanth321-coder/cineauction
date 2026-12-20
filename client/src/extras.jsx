import { useEffect, useRef, useState } from 'react'
import { celebrate } from './sound.jsx'
import { Slot, useWishlist } from './features.jsx'

function Poster({ movie, price, star }) {
  return <figure className="extra-card">
    {movie.posterUrl ? <img src={movie.posterUrl} alt="" loading="lazy" /> : <div className="extra-noposter">🎬</div>}
    {star}<figcaption><strong>{movie.title}</strong><span>{movie.releaseYear}{price}</span></figcaption>
  </figure>
}

export function Extras({ room, player }) {
  const [view, setView] = useState(null)
  const wish = useWishlist(room.roomCode)
  const [won, setWon] = useState(null)
  const mine = (room.collections || []).filter(item => item.playerId === player.id)
  const seen = useRef(mine.length)
  const next = room.movies.filter(movie => movie.status === 'AVAILABLE')
    .sort((a, b) => (a.auctionCount || 0) - (b.auctionCount || 0)).slice(0, 12)

  useEffect(() => {
    if (mine.length > seen.current) { setWon(mine[mine.length - 1]); celebrate() }
    seen.current = mine.length
  }, [mine.length])

  useEffect(() => {
    if (!won) return
    const timer = setTimeout(() => setWon(null), 3500)
    return () => clearTimeout(timer)
  }, [won])

  return <>
    <Slot id="ca-top-slot"><button type="button" className="ca-top-button" onClick={() => setView('mine')}>🎬<span className="ca-lbl"> My movies </span>({mine.length})</button></Slot>
    {room.status === 'IN_PROGRESS' && <Slot id="ca-bid-slot"><button type="button" onClick={() => setView('next')}>Next movies</button></Slot>}
    {view && <div className="extra-sheet" role="dialog" aria-modal="true" aria-label={view === 'mine' ? 'My movies' : 'Next movies'}>
      <header><h2>{view === 'mine' ? 'My movies' : 'Next movies'}</h2><button type="button" onClick={() => setView(null)}>Close</button></header>
      <div className="extra-grid">
        {(view === 'mine' ? mine : next).map(movie => <Poster key={movie.movieId || movie.id} movie={movie}
          star={view === 'next' ? <button type="button" className="fx-star" aria-label="Wishlist" onClick={() => wish.toggle(movie.id)}>{wish.list.includes(movie.id) ? '⭐' : '☆'}</button> : null}
          price={view === 'mine' ? ` · ₹${(movie.purchasePrice / 100000).toLocaleString('en-IN')} lakh` : ''} />)}
      </div>
      {!(view === 'mine' ? mine : next).length && <p>{view === 'mine' ? 'You haven’t won a movie yet.' : 'No more movies are waiting.'}</p>}
    </div>}
    {won && <div className="congrats" role="status" onClick={() => setWon(null)}>
      <h2>🎉 Congratulations! 🎉</h2><p>You won</p><Poster movie={won} />
    </div>}
  </>
}

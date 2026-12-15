import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { champion } from './sound.jsx'

const lakh = value => `₹${(Number(value || 0) / 100000).toLocaleString('en-IN')} lakh`
const points = value => Number(value || 0).toFixed(1)

export function Winner({ room }) {
  const winners = room.ratingsComplete ? room.leaderboard.filter(p => p.isWinner) : []
  useEffect(() => { if (winners.length) champion() }, [winners.length])

  return <main className="win-page">
    {winners.length > 0 && <div className="confetti" aria-hidden="true">{Array.from({ length: 40 }, (_, i) =>
      <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 10) * 0.3}s`, background: ['#ffc531', '#4fe0e8', '#ff4d6d', '#fff'][i % 4] }} />)}</div>}
    <section className="win-hero">
      <div className="trophy">{winners.length ? '🏆' : '🎬'}</div>
      <p>{winners.length > 1 ? 'Joint champions' : winners.length ? 'Champion' : 'Game over'}</p>
      <h1>{winners.length ? winners.map(p => p.username).join(' & ') : 'No winner this time'}</h1>
      <p>{winners.length ? `${points(winners[0].totalRating)} IMDb points` : 'Some movies have no IMDb rating, so the game can’t pick a fair winner.'}</p>
    </section>
    <h2>Scoreboard</h2>
    {room.leaderboard.map((p, i) => <article className={`win-row${winners.some(w => w.playerId === p.playerId) ? ' first' : ''}`} key={p.playerId}>
      <header><strong>{room.ratingsComplete ? `${['🥇', '🥈', '🥉'][(p.rank || i + 1) - 1] || `#${p.rank}`} ` : ''}{p.username}</strong><b>{points(p.totalRating)}</b></header>
      <small>Spent {lakh(p.totalSpent)}</small>
      <div className="win-movies">{room.collections.filter(m => m.playerId === p.playerId).map(m => <figure key={m.movieId}>
        {m.posterUrl ? <img src={m.posterUrl} alt="" loading="lazy" /> : <div>🎬</div>}
        <figcaption>{m.title}<br />{m.ratingSnapshot == null ? 'Not rated' : `★ ${points(m.ratingSnapshot)}`}</figcaption>
      </figure>)}</div>
    </article>)}
    <p>Most IMDb points wins. A tie goes to whoever spent less, then whoever has the highest rated movie.</p>
    <Link className="primary-button win-again" to="/dashboard">Play again</Link>
  </main>
}

import { Link, useNavigate } from 'react-router-dom'
import { InstallPrompt } from './features.jsx'
import { useEffect } from 'react'
import './screens.css'

const Brand = () => <Link className="ca-brand" to="/"><img src="/ca/logo.png" alt="" />CINE<b>AUCTION</b></Link>

export function ArenaHome() {
  return <main className="ca"><InstallPrompt />
    <div className="ca-stage home">
      <div className="ca-strip" /><div className="ca-spot" /><div className="ca-fog" />
      <nav><Brand /><div className="ca-links"><a href="#top" className="on">Home</a><a href="#how">How it Works</a><Link to="/credits">About</Link></div>
        <div className="ca-navbtns"><Link className="ca-btn dark" to="/play">Sign In</Link><Link className="ca-btn" to="/play">Join the Arena →</Link></div></nav>
      <section className="ca-hero" id="top">
        <div className="ca-copy"><span className="ca-pill"><i>●</i> THE MOVIE AUCTION ARENA</span>
          <h1>Every great film<br />has a <em>price.</em></h1>
          <p>Bid. Win. Own. — The ultimate movie auction experience is here.</p>
          <div className="ca-actions"><Link className="ca-btn big" to="/play">Start Bidding →</Link><Link className="ca-play" to="/rooms/join"><span>▶</span>I have a room code</Link></div></div>
        <div className="ca-posters" aria-hidden="true">{['Monsoon Road', 'The Last Reel', 'Salt & Thunder'].map((title, i) => <div key={title} className={`ca-poster p${i}`}><i /><span>{title}</span></div>)}</div>
      </section>
    </div>
    <section className="ca-how" id="how"><div><small><u />HOW IT WORKS</small><h2>Simple. Exciting. Fair.</h2><p>Join the auction, place your bid, and win your favorite movies.</p></div>
      {[['🔨', '1. Join the Arena', 'Create your account and enter the auction.'], ['📊', '2. Place Your Bid', 'Bid in real-time and outbid others.'], ['🏆', '3. Win & Own', 'The highest bidder gets the movie!']].map(([icon, title, text], i) =>
        <article key={title}><span>{icon}</span><h3>{title}</h3><p>{text}</p></article>)}
    </section>
  </main>
}

export function ArenaLobby({ player, exit }) {
  const go = useNavigate()
  useEffect(() => { if (sessionStorage.getItem('ca-invite')) go('/rooms/join') }, [])
  return <main className="ca">
    <div className="ca-stage lobby">
      <nav><Brand /><div className="ca-navbtns"><span className="ca-avatar" title={player.name}>👤</span><button type="button" className="ca-btn" onClick={exit}>Change Player</button></div></nav>
      <section className="ca-hero">
        <div className="ca-copy"><small><i>●</i> PLAYER LOBBY</small>
          <h1>Good to have you<br /><em>in the room.</em></h1>
          <p>Create a private screening for your crew or join with a room code.</p>
          <div className="ca-actions"><Link className="ca-btn big" to="/rooms/new">👥 Create a room <span>→</span></Link><Link className="ca-btn ghost big" to="/rooms/join">👥 Join with a room code <span>→</span></Link></div></div>
      </section>
    </div>
    <section className="ca-recent"><div><small>HOW TO WIN</small><h2>The credits are waiting.</h2><p>Collect the highest total IMDb rating. The winner appears when the auction ends.</p></div><Link className="ca-btn ghost" to="/history">View all games →</Link></section>
  </main>
}

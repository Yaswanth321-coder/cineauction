import { Link } from 'react-router-dom'
import './screens.css'

const Brand = () => <Link className="ca-brand" to="/"><i>▶</i>CINE<b>AUCTION</b></Link>

export function ArenaHome() {
  return <main className="ca">
    <nav><Brand /><div className="ca-links"><a href="#top" className="on">Home</a><a href="#how">How it works</a><Link to="/credits">About</Link></div>
      <div className="ca-navbtns"><Link className="ca-btn ghost" to="/play">Sign In</Link><Link className="ca-btn" to="/play">Join the Arena →</Link></div></nav>
    <section className="ca-hero" id="top">
      <div className="ca-copy"><span className="ca-pill">● THE MOVIE AUCTION ARENA</span>
        <h1>Every great film<br />has a <em>price.</em></h1>
        <p>Bid. Win. Own. The ultimate movie auction experience is here.</p>
        <div className="ca-actions"><Link className="ca-btn big" to="/play">Start Bidding →</Link><Link className="ca-btn ghost big" to="/rooms/join">I have a room code</Link></div></div>
      <div className="ca-posters" aria-hidden="true">{['Monsoon Road', 'The Last Reel', 'Salt & Thunder'].map((title, i) => <div key={title} className={`ca-poster p${i}`}><span>{title}</span></div>)}</div>
      <div className="ca-seats" />
    </section>
    <section className="ca-how" id="how"><div><small>— HOW IT WORKS</small><h2>Simple. Exciting. Fair.</h2><p>Join the auction, place your bid, and build your movie collection.</p></div>
      {[['🔨', '1. Join the Arena', 'Pick a name and enter a room.'], ['📊', '2. Place Your Bid', 'Bid in real time and outbid others.'], ['🏆', '3. Win & Own', 'Highest total IMDb rating wins the game.']].map(([icon, title, text]) =>
        <article key={title}><span>{icon}</span><h3>{title}</h3><p>{text}</p></article>)}
    </section>
  </main>
}

export function ArenaLobby({ player, exit }) {
  return <main className="ca">
    <nav><Brand /><div className="ca-navbtns"><span>👤 {player.name}</span><button type="button" className="ca-btn" onClick={exit}>Change Player</button></div></nav>
    <section className="ca-hero">
      <div className="ca-copy"><small>● PLAYER LOBBY</small>
        <h1>Good to have you<br /><em>in the room.</em></h1>
        <p>Create a private screening for your crew or join with a room code.</p>
        <div className="ca-actions"><Link className="ca-btn big" to="/rooms/new">👥 Create a room →</Link><Link className="ca-btn ghost big" to="/rooms/join">Join with a room code →</Link></div></div>
      <div className="ca-screen" aria-hidden="true">CINE<b>AUCTION</b><small>BID • WATCH • WIN</small></div>
      <div className="ca-seats" />
    </section>
    <section className="ca-recent"><small>HOW TO WIN</small><h2>The credits are waiting.</h2><p>Collect the highest total IMDb rating. The winner appears when the auction ends.</p></section>
  </main>
}

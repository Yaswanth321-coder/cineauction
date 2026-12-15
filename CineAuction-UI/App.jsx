import React, { useMemo, useState } from "react";
import "./game.css";

const movies = [
  { title: "Velicham", year: 2008, genre: "Drama", duration: "2h 15m", art: "poster-one" },
  { title: "Malarvizhi", year: 2011, genre: "Romance", duration: "2h 08m", art: "poster-two" },
  { title: "Theeram", year: 2013, genre: "Drama", duration: "2h 12m", art: "poster-three" },
  { title: "Paathai", year: 2016, genre: "Adventure", duration: "2h 20m", art: "poster-four" },
  { title: "Maraiyadhae", year: 2019, genre: "Thriller", duration: "2h 05m", art: "poster-five" },
  { title: "Kadalveli", year: 2020, genre: "Drama", duration: "2h 18m", art: "poster-six" },
  { title: "Nizhalgal", year: 2021, genre: "Romance", duration: "2h 10m", art: "poster-seven" },
  { title: "Vaanam Varai", year: 2022, genre: "Drama", duration: "2h 16m", art: "poster-eight" },
  { title: "Uyirthedi", year: 2023, genre: "Thriller", duration: "2h 22m", art: "poster-nine" },
  { title: "Puthu Ulagam", year: 2024, genre: "Drama", duration: "2h 14m", art: "poster-ten" },
];
const categories = ["Hollywood · English", "Bollywood · Hindi", "Tollywood · Telugu", "Kollywood · Tamil", "Mollywood · Malayalam", "Sandalwood · Kannada", "Japanese cinema · Japanese", "Korean cinema · Korean", "French cinema · French"];

function Logo() {
  return <div className="brand"><span className="reel">✿</span><i /> <span>CINE<span className="brand-accent">AUCTION</span></span></div>;
}
function Header({ onNavigate, right = "Menu" }) {
  return <header className="topbar"><button className="brand-button" onClick={() => onNavigate("home")}><Logo /></button><nav><button onClick={() => onNavigate("home")}>Home</button><button onClick={() => onNavigate("lobby")}>Auctions</button><button onClick={() => onNavigate("how")}>How it works</button><button onClick={() => onNavigate("about")}>About</button></nav><button className="menu-button" aria-label={right}>☰</button></header>;
}
function App() {
  const [page, setPage] = useState("home");
  const [roomName, setRoomName] = useState("roommates’ screening");
  const [preset, setPreset] = useState("Movie night");
  const [selectedCats, setSelectedCats] = useState(["Kollywood · Tamil"]);
  const [fromYear, setFromYear] = useState("2000");
  const [toYear, setToYear] = useState("2026");
  const [budget, setBudget] = useState("10");
  const [playersMax, setPlayersMax] = useState("4");
  const [collection, setCollection] = useState("5");
  const [openingBid, setOpeningBid] = useState("30");
  const [increment, setIncrement] = useState("1");
  const [timer, setTimer] = useState("10");
  const [roomType, setRoomType] = useState("Private");
  const [roomCode, setRoomCode] = useState("VECH5E");
  const [players, setPlayers] = useState([{ name: "roommate", host: true, ready: true }, { name: "You", host: false, ready: false }]);
  const [isReady, setIsReady] = useState(false);
  const [currentMovie, setCurrentMovie] = useState(0);
  const [bid, setBid] = useState(30);
  const [highestBidder, setHighestBidder] = useState("Opening bid");
  const [seconds, setSeconds] = useState(10);
  const [joinedCode, setJoinedCode] = useState("");
  const [notice, setNotice] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);

  const chosenMovies = useMemo(() => movies.filter(m => m.year >= Number(fromYear) && m.year <= Number(toYear)), [fromYear, toYear]);
  const flash = (msg) => { setNotice(msg); window.setTimeout(() => setNotice(""), 2600); };
  const toggleCat = (cat) => setSelectedCats(old => old.includes(cat) ? old.filter(x => x !== cat) : [...old, cat]);
  const createRoom = () => { if (!roomName.trim() || selectedCats.length === 0) return flash("Add a room name and choose at least one cinema category."); setRoomCode(Math.random().toString(36).slice(2,8).toUpperCase()); setPage("waiting"); };
  const joinRoom = () => { if (joinedCode.trim().length < 4) return flash("Enter a valid room code."); setRoomCode(joinedCode.trim().toUpperCase()); setPage("waiting"); };
  const placeBid = () => { setBid(v => v + Number(increment || 1)); setHighestBidder("You"); setSeconds(Number(timer)); flash("Your bid is now the highest."); };
  const nextMovie = () => { setCurrentMovie(v => (v + 1) % movies.length); setBid(Number(openingBid)); setHighestBidder("Opening bid"); setSeconds(Number(timer)); };

  return <div className="app-shell">
    <Header onNavigate={(p) => setPage(p)} />
    {page === "home" && <main className="home-page">
      <section className="hero">
        <div className="hero-copy"><div className="eyebrow"><span className="pulse-dot" /> THE MOVIE AUCTION ARENA</div><h1>Every great film<br/>has a <em>price.</em></h1><p>Bid. Win. Own. — The ultimate movie auction experience is here.</p><div className="hero-actions"><button className="primary" onClick={() => setPage("lobby")}>Start bidding <span>→</span></button><button className="text-action" onClick={() => setPage("how")}><span className="play">▶</span> Watch demo</button></div></div>
        <div className="poster-stage"><div className="hero-poster poster-one"><b>INTERSTELLAR</b></div><div className="hero-poster poster-two"><b>INCEPTION</b></div><div className="hero-poster poster-three"><b>THE DARK KNIGHT</b></div></div>
      </section>
      <section className="how-strip"><div><div className="eyebrow">HOW IT WORKS</div><h2>Simple. Exciting. Fair.</h2><p>Join the auction, place your bid, and win your favorite movies.</p></div>{["Join the Arena","Place Your Bid","Win & Own"].map((x,i)=><div className="step-card" key={x}><strong>{["⚒","▥","🏆"][i]}</strong><b>{i+1}. {x}</b><small>{["Create your account and enter the auction.","Bid in real-time and outbid others.","The highest bidder gets the movie!"][i]}</small></div>)}</section>
    </main>}
    {page === "lobby" && <main className="lobby-page"><div className="lobby-intro"><div className="eyebrow"><span className="pulse-dot"/> PLAYER LOBBY</div><h1>Good to have you<br/><em>in the room.</em></h1><p>Create a private screening for your crew or join with a room code.</p><div className="hero-actions"><button className="primary" onClick={() => setPage("create")}>♟ Create a room <span>→</span></button><div className="join-inline"><input value={joinedCode} onChange={e=>setJoinedCode(e.target.value)} placeholder="Enter room code"/><button className="secondary" onClick={joinRoom}>Join room →</button></div></div></div><div className="recent-card"><div><div className="eyebrow">YOUR RECENT GAMES</div><h2>The credits are waiting.</h2><p>Finished auctions will appear here when you're connected.</p></div><button className="secondary" onClick={() => flash("No completed games yet.")}>View all games →</button></div></main>}
    {page === "create" && <main className="create-page"><div className="eyebrow gold">CREATE A ROOM <span className="eyebrow-line"/></div><h1 className="editorial-title">Set the scene.</h1><p className="subhead">Room settings lock when the auction begins.</p>
      <div className="presets">{[["Quick game","5 movies","5 seconds","⚡"],["Easy start","5 movies","10 seconds","★"],["Movie night","10 movies","10 seconds","🎬"]].map(([name,count,time,icon])=><button key={name} className={preset===name?"preset selected":"preset"} onClick={()=>{setPreset(name);setCollection(count.split(" ")[0]);setTimer(time.split(" ")[0]);}}><span>{icon}</span><b>{name}</b><small>· {count} · {time}</small></button>)}</div>
      <label className="field full"><b>Room name</b><input value={roomName} onChange={e=>setRoomName(e.target.value)} /></label>
      <section className="category-section"><h2>Choose your cinema</h2><div className="category-grid">{categories.map(cat=><label key={cat} className="check-label"><input type="checkbox" checked={selectedCats.includes(cat)} onChange={()=>toggleCat(cat)}/><span>{cat}</span></label>)}</div><p className="hint">You can select multiple categories.</p></section>
      <div className="settings-grid">
        <label className="field"><b>Movies from year</b><select value={fromYear} onChange={e=>setFromYear(e.target.value)}>{Array.from({length:57},(_,i)=>1970+i).map(y=><option key={y}>{y}</option>)}</select></label>
        <label className="field"><b>To year</b><select value={toYear} onChange={e=>setToYear(e.target.value)}>{Array.from({length:57},(_,i)=>1970+i).map(y=><option key={y}>{y}</option>)}</select></label>
        <label className="field"><b>Money per player (₹ crore)</b><input type="number" min="1" value={budget} onChange={e=>setBudget(e.target.value)}/></label>
        <label className="field"><b>How many players</b><select value={playersMax} onChange={e=>setPlayersMax(e.target.value)}>{[2,3,4,5,6,8,10].map(x=><option key={x}>{x}</option>)}</select></label>
        <label className="field"><b>Starting price (₹ lakh)</b><input type="number" min="1" value={openingBid} onChange={e=>setOpeningBid(e.target.value)}/></label>
        <label className="field"><b>Movies each player buys</b><select value={collection} onChange={e=>setCollection(e.target.value)}>{[3,5,10,15].map(x=><option key={x} value={x}>{x} movies</option>)}</select></label>
        <label className="field"><b>Smallest raise (₹ lakh)</b><input type="number" min="1" value={increment} onChange={e=>setIncrement(e.target.value)}/></label>
        <label className="field"><b>Time to bid</b><select value={timer} onChange={e=>setTimer(e.target.value)}>{[5,10,15,20,30].map(x=><option key={x} value={x}>{x} seconds</option>)}</select></label>
        <label className="field full"><b>Room type</b><select value={roomType} onChange={e=>setRoomType(e.target.value)}><option>Private</option><option>Public</option></select></label>
      </div>
      <button className="primary create-submit" onClick={createRoom}>Create room</button><button className="back-link" onClick={()=>setPage("lobby")}>Back to player lobby</button>
    </main>}
    {page === "waiting" && <main className="waiting-page"><div className="waiting-heading"><div><div className="eyebrow gold">● WAITING ROOM · LOBBY</div><h1>{roomName}</h1><p>Browse the room code and wait for at least one more player.</p></div><div className="code-card"><small>ROOM CODE</small><strong>{roomCode}</strong><button onClick={()=>{navigator.clipboard?.writeText(roomCode);flash("Room code copied.");}}>▢ Copy invite code</button></div></div>
      <div className="waiting-grid"><section className="panel players-panel"><h2>♟ Players <small>{players.length} / {playersMax}</small></h2>{players.map((p,i)=><div className="player-row" key={p.name}><span className="avatar">{p.name[0].toUpperCase()}</span><b>{p.name} {p.host&&<i>HOST</i>}</b><span className={p.ready?"ready":"not-ready"}>● {p.ready?"READY":"NOT READY"}</span>{p.host&&players.length>1&&<button className="kick" onClick={()=>setPlayers(old=>old.filter((_,n)=>n!==i))}>Remove</button>}</div>)}<p className="hint">↗ Share the room code and wait for your crew.</p></section>
      <section className="panel room-settings"><h2>⚙ Room Settings</h2>{[["Cinema categories",selectedCats.map(x=>x.split(" · ")[0]).join(", ")||"—"],["Release years",`${fromYear}–${toYear}`],["Player budget",`₹${budget} crore`],["Opening bid",`₹${openingBid} lakh`],["Collection",`${collection} movies each`],["Auction timer",`${timer}s`],["Minimum increment",`₹${increment} lakh`]].map(([k,v])=><div className="setting-row" key={k}><span>{k}</span><b>{v}</b></div>)}<div className="room-actions"><button className="secondary" onClick={()=>setIsReady(v=>!v)}>{isReady?"✓ Set not ready":"✓ Set ready"}</button><button className="primary" disabled={!isReady} onClick={()=>{setPage("auction");setBid(Number(openingBid));}}>▶ Start auction</button></div></section></div>
      <section className="panel catalog"><div className="catalog-heading"><div><h2>🎬 Movie catalogue</h2><p>Choose movies from the catalogue. You'll be able to bid once the auction starts.</p></div><b>{chosenMovies.length} available · {collection} needed</b></div><div className="movie-grid">{chosenMovies.slice(0,10).map((m,i)=><article className="movie-card" key={m.title}><div className={`movie-art ${m.art}`}><span>{m.title}</span></div><b>{m.title}</b><small>{m.year} · {m.genre} · {m.duration}</small><em>● Available</em></article>)}</div></section>
    </main>}
    {page === "auction" && <main className="auction-page"><div className="eyebrow gold">LIVE AUCTION <span className="live-pill">● LIVE</span></div><div className="auction-head"><div><h1>Tonight's feature.</h1><p>One film. One winning bid. Make it yours.</p></div><div className="timer-card"><small>TIME LEFT</small><strong>{String(seconds).padStart(2,"0")}s</strong><button onClick={()=>setSeconds(Number(timer))}>Reset timer</button></div></div><div className="auction-layout"><section className="feature-poster"><div className={`movie-art big ${movies[currentMovie].art}`}><span>{movies[currentMovie].title}</span></div><div className="feature-meta"><h2>{movies[currentMovie].title}</h2><p>{movies[currentMovie].year} · {movies[currentMovie].genre} · {movies[currentMovie].duration}</p></div></section><section className="panel bid-panel"><div className="eyebrow">CURRENT HIGHEST BID</div><strong className="bid-amount">₹{bid} <small>LAKH</small></strong><p>Leading bidder: <b>{highestBidder}</b></p><div className="bid-controls"><button className="primary" onClick={placeBid}>Raise bid + ₹{increment} lakh</button><button className="secondary" onClick={()=>setSeconds(s=>Math.max(0,s-1))}>Tick timer</button></div><div className="setting-row"><span>Your remaining budget</span><b>₹{Math.max(0,Number(budget)*100-bid)} lakh</b></div><button className="next-movie" onClick={nextMovie}>Close round & next movie →</button></section></div><section className="panel auction-foot"><div><b>Players in the arena</b><p>{players.map(p=>p.name).join(" · ")}</p></div><button className="secondary" onClick={()=>setPage("waiting")}>Back to room</button></section></main>}
    {["how","about"].includes(page) && <main className="simple-page"><div className="eyebrow gold">{page==="how"?"HOW IT WORKS":"ABOUT CINEAUCTION"}</div><h1>{page==="how"?"The best seat is at the table.":"A new way to own movie night."}</h1><p>{page==="how"?"Create a room, invite your friends, and compete in a timed auction for the films you love.":"CineAuction turns choosing a movie into a friendly, strategic auction night."}</p><button className="primary" onClick={()=>setPage("lobby")}>Enter the arena →</button></main>}
    {notice && <div className="toast">{notice}</div>}
  </div>;
}
export default App;

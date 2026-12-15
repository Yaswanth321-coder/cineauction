// Run from the cinebid folder: node cinebid-extras.mjs
import { readFileSync, writeFileSync, existsSync } from 'node:fs'

const app = 'client/src/App.jsx', sound = 'client/src/sound.jsx', css = 'client/src/game.css'
if (!existsSync(sound) || !existsSync(css)) { console.log('NOT FIXED: install cinebid-complete-ui.zip first.'); process.exit(1) }

let code = readFileSync(app, 'utf8')
const edits = [
  ["from './sound.jsx'", "from './sound.jsx'\nimport { Extras } from './extras.jsx'"],
  ['return <LiveAuction room={room} player={player} socket={socketRef.current} error={error} setError={setError} notice={notice} />',
   'return <><LiveAuction room={room} player={player} socket={socketRef.current} error={error} setError={setError} notice={notice} /><Extras room={room} player={player} /></>'],
  ['return <FinishedGame room={room} />', 'return <><FinishedGame room={room} /><Extras room={room} player={player} /></>'],
]
if (!code.includes("from './extras.jsx'")) {
  if (!edits.every(([find]) => code.includes(find))) { console.log('NOT FIXED: App.jsx differs.'); process.exit(1) }
  for (const [find, replace] of edits) code = code.replace(find, () => replace)
  writeFileSync(app, code)
}

writeFileSync('client/src/extras.jsx', "import { useEffect, useRef, useState } from 'react'\nimport { celebrate } from './sound.jsx'\n\nfunction Poster({ movie, price }) {\n  return <figure className=\"extra-card\">\n    {movie.posterUrl ? <img src={movie.posterUrl} alt=\"\" loading=\"lazy\" /> : <div className=\"extra-noposter\">\ud83c\udfac</div>}\n    <figcaption><strong>{movie.title}</strong><span>{movie.releaseYear}{price}</span></figcaption>\n  </figure>\n}\n\nexport function Extras({ room, player }) {\n  const [view, setView] = useState(null)\n  const [won, setWon] = useState(null)\n  const mine = (room.collections || []).filter(item => item.playerId === player.id)\n  const seen = useRef(mine.length)\n  const next = room.movies.filter(movie => movie.status === 'AVAILABLE')\n    .sort((a, b) => (a.auctionCount || 0) - (b.auctionCount || 0)).slice(0, 12)\n\n  useEffect(() => {\n    if (mine.length > seen.current) { setWon(mine[mine.length - 1]); celebrate() }\n    seen.current = mine.length\n  }, [mine.length])\n\n  useEffect(() => {\n    if (!won) return\n    const timer = setTimeout(() => setWon(null), 3500)\n    return () => clearTimeout(timer)\n  }, [won])\n\n  return <>\n    <div className=\"extra-buttons\">\n      <button type=\"button\" onClick={() => setView('mine')}>My movies ({mine.length})</button>\n      {room.status === 'IN_PROGRESS' && <button type=\"button\" onClick={() => setView('next')}>Next movies</button>}\n    </div>\n    {view && <div className=\"extra-sheet\" role=\"dialog\" aria-modal=\"true\" aria-label={view === 'mine' ? 'My movies' : 'Next movies'}>\n      <header><h2>{view === 'mine' ? 'My movies' : 'Next movies'}</h2><button type=\"button\" onClick={() => setView(null)}>Close</button></header>\n      <div className=\"extra-grid\">\n        {(view === 'mine' ? mine : next).map(movie => <Poster key={movie.movieId || movie.id} movie={movie}\n          price={view === 'mine' ? ` \u00b7 \u20b9${(movie.purchasePrice / 100000).toLocaleString('en-IN')} lakh` : ''} />)}\n      </div>\n      {!(view === 'mine' ? mine : next).length && <p>{view === 'mine' ? 'You haven\u2019t won a movie yet.' : 'No more movies are waiting.'}</p>}\n    </div>}\n    {won && <div className=\"congrats\" role=\"status\" onClick={() => setWon(null)}>\n      <h2>\ud83c\udf89 Congratulations! \ud83c\udf89</h2><p>You won</p><Poster movie={won} />\n    </div>}\n  </>\n}\n")

const applause = `
export function celebrate() {
  [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, 0.8 + i * 0.12, 0.3, 'triangle', 0.25))
}
`
if (!readFileSync(sound, 'utf8').includes('function celebrate')) writeFileSync(sound, readFileSync(sound, 'utf8') + applause)
if (!readFileSync(css, 'utf8').includes('/* extras */')) writeFileSync(css, readFileSync(css, 'utf8') + "\n/* extras */\nbody .upcoming-menu-button, body .upcoming-movies-panel { display: none; }\n.extra-buttons { position: fixed; right: 8px; top: 42%; z-index: 20; display: grid; gap: 10px; }\nbody .extra-buttons button { padding: 10px 12px; font-size: .85rem; }\n.extra-sheet, .congrats { position: fixed; inset: 0; z-index: 40; overflow-y: auto; padding: 20px; background: #090e22f2; }\n.congrats { z-index: 50; display: grid; justify-items: center; align-content: center; text-align: center; }\n.extra-sheet header { display: flex; justify-content: space-between; align-items: center; gap: 12px; }\nbody .extra-sheet button { padding: 10px 18px; }\n.extra-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 14px; margin-top: 16px; }\n.extra-card { margin: 0; }\n.extra-card img, .extra-noposter { width: 100%; aspect-ratio: 2 / 3; object-fit: cover; border-radius: 12px; border: 2px solid var(--edge); }\n.extra-noposter { display: grid; place-content: center; font-size: 3rem; background: var(--panel); }\n.extra-card figcaption { display: grid; gap: 2px; margin-top: 6px; }\n.congrats h2 { font-size: clamp(2.4rem, 9vw, 4.5rem); color: var(--gold); margin: 0; }\n.congrats .extra-card { width: min(220px, 60vw); }\n")
console.log('Done: congratulations screen, My movies and Next movies added.')

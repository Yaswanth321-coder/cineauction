// Run from the cinebid folder: node cinebid-sound.mjs
import { readFileSync, writeFileSync, existsSync } from 'node:fs'

const app = 'client/src/App.jsx', sound = 'client/src/sound.jsx'
if (!existsSync(sound)) { console.log('NOT FIXED: install cinebid-complete-ui.zip first.'); process.exit(1) }

// 1. Remove the soundtrack player from the auction screen.
let code = readFileSync(app, 'utf8')
const player = '<MovieMusic room={room} player={player} movie={auction.movie} />'
if (code.includes(player)) { writeFileSync(app, code.replace(player, '')); console.log('Soundtrack player removed.') }
else console.log('Soundtrack player already removed, or code differs.')

// 2. New bidding sounds: a "cha-ching" on your button, a wooden knock when a bid lands.
let audio = readFileSync(sound, 'utf8')
if (audio.includes('cha-ching')) console.log('Sounds already changed.')
else if (!/^  bid: \(\) => .*$/m.test(audio)) console.log('NOT FIXED: bid sound differs.')
else {
  audio = audio.replace(/^  bid: \(\) => .*$/m, "  bid: () => { tone(190, 0, 0.09, 'triangle', 0.5); tone(125, 0.1, 0.12, 'triangle', 0.5) },")
  audio += `
// cha-ching when you press Place bid
document.addEventListener('click', event => {
  if (!event.target.closest?.('.auction-submit-button')) return
  unlock()
  tone(1568, 0, 0.08, 'square', 0.1)
  tone(2093, 0.07, 0.35, 'sine', 0.3)
  tone(2637, 0.07, 0.35, 'sine', 0.15)
  navigator.vibrate?.(40)
})
`
  writeFileSync(sound, audio)
  console.log('Bidding sounds changed.')
}

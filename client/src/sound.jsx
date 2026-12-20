import { useEffect, useRef, useState } from 'react'

// All effects are generated in the browser, so there are no audio files to add.
let context
let muted = false
let voice = { on: true, name: '', rate: 1.1, pitch: 1 }
try { voice = { ...voice, ...JSON.parse(localStorage.getItem('cinebid-voice')) } } catch {}

// Announcer voices come from each device's browser and operating system.
function say(text, interrupt = true) {
  const speech = window.speechSynthesis
  if (muted || !voice.on || !speech) return
  if (interrupt) speech.cancel()
  const line = new SpeechSynthesisUtterance(text)
  const chosen = speech.getVoices().find(item => item.name === voice.name)
  if (chosen) { line.voice = chosen; line.lang = chosen.lang }
  line.rate = voice.rate
  line.pitch = voice.pitch
  speech.speak(line)
}
const money = value => value >= 10000000 ? `${+(value / 10000000).toFixed(2)} crore` : `${+(value / 100000).toFixed(2)} lakh`

function unlock() {
  const Audio = window.AudioContext || window.webkitAudioContext
  if (!Audio) return
  context ||= new Audio()
  if (context.state === 'suspended') context.resume()
}
window.addEventListener('pointerdown', unlock)
window.addEventListener('keydown', unlock)

function tone(freq, delay = 0, length = 0.12, type = 'square', volume = 0.12) {
  if (muted || context?.state !== 'running') return
  const start = context.currentTime + delay
  const osc = context.createOscillator()
  const gain = context.createGain()
  osc.type = type
  osc.frequency.value = freq
  gain.gain.setValueAtTime(volume, start)
  gain.gain.exponentialRampToValueAtTime(0.001, start + length)
  osc.connect(gain).connect(context.destination)
  osc.start(start)
  osc.stop(start + length)
}

const effects = {
  lot: () => [392, 523, 659].forEach((f, i) => tone(f, i * 0.11, 0.22, 'sawtooth', 0.09)),
  bid: () => { tone(190, 0, 0.09, 'triangle', 0.5); tone(125, 0.1, 0.12, 'triangle', 0.5) },
  outbid: () => { tone(330, 0, 0.16); tone(247, 0.14, 0.25) },
  tick: () => tone(1000, 0, 0.05),
  urgent: () => { tone(1500, 0, 0.07); tone(1500, 0.12, 0.07) },
  sold: () => { [0, 0.18].forEach(d => tone(140, d, 0.14, 'triangle', 0.5)); [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.4 + i * 0.09, 0.25)) },
  unsold: () => { tone(220, 0, 0.25, 'sawtooth'); tone(165, 0.22, 0.4, 'sawtooth') },
}

export function useAuctionSounds(room, auction, player, now) {
  const previous = useRef({})
  const seconds = auction ? Math.max(0, Math.ceil((auction.endsAt - now) / 1000)) : null

  useEffect(() => {
    const last = previous.current
    if (!auction) return
    if (last.id !== auction.id) {
      const status = room.movies.find(movie => movie.id === last.movieId)?.status
      if (status === 'SOLD') { effects.sold(); say(`Sold to ${last.name} for ${money(last.bid)}`) }
      else if (last.id) { effects.unsold(); say('Unsold') }
      setTimeout(effects.lot, last.id ? 1000 : 0)
      say(`Next movie, ${auction.movie.title}. Opening at ${money(auction.highestBid)}`, false)
    } else if (auction.highestBidderId && (last.bid !== auction.highestBid || last.leader !== auction.highestBidderId)) {
      if (last.leader === player.id && auction.highestBidderId !== player.id) effects.outbid()
      else effects.bid()
      say(`${money(auction.highestBid)}, ${auction.highestBidderName}`)
    }
    previous.current = { id: auction.id, movieId: auction.movie.id, bid: auction.highestBid, leader: auction.highestBidderId, name: auction.highestBidderName }
  }, [auction?.id, auction?.highestBid, auction?.highestBidderId])

  useEffect(() => {
    if (auction?.highestBidderId && seconds === 4) say('Going once')
    if (auction?.highestBidderId && seconds === 2) say('Going twice')
    if (seconds > 0 && seconds <= 3) effects.urgent()
    else if (seconds > 3 && seconds <= 10) effects.tick()
  }, [seconds])
}

export function SoundToggle() {
  const [off, setOff] = useState(muted)
  const [settings, setSettings] = useState(voice)
  const [voices, setVoices] = useState([])

  useEffect(() => {
    const speech = window.speechSynthesis
    if (!speech) return
    const load = () => setVoices(speech.getVoices())
    load()
    speech.addEventListener('voiceschanged', load)
    return () => speech.removeEventListener('voiceschanged', load)
  }, [])

  function change(update) {
    voice = { ...voice, ...update }
    setSettings(voice)
    try { localStorage.setItem('cinebid-voice', JSON.stringify(voice)) } catch {}
    if (!voice.on) window.speechSynthesis?.cancel()
  }

  function toggle() {
    muted = !off
    setOff(muted)
    if (muted) window.speechSynthesis?.cancel()
    unlock()
  }

  return <div className="sound-controls">
    <span id="ca-top-slot" className="ca-top-slot" />
    <button type="button" className="quiet-button" aria-pressed={off} onClick={toggle}>{off ? '🔇' : '🔊'}<span className="ca-lbl">{off ? ' Sound off' : ' Sound on'}</span></button>
    <details>
      <summary className="quiet-button">🎙️<span className="ca-lbl"> Voice</span></summary>
      <div className="voice-panel">
        <label><input type="checkbox" checked={settings.on} onChange={e => change({ on: e.target.checked })} /> Announcer on</label>
        <label>Voice
          <select value={settings.name} onChange={e => change({ name: e.target.value })}>
            <option value="">Device default</option>
            {voices.map(item => <option key={item.name} value={item.name}>{item.name} ({item.lang})</option>)}
          </select>
        </label>
        <label>Speed<input type="range" min="0.7" max="1.6" step="0.1" value={settings.rate} onChange={e => change({ rate: Number(e.target.value) })} /></label>
        <label>Pitch<input type="range" min="0.5" max="1.8" step="0.1" value={settings.pitch} onChange={e => change({ pitch: Number(e.target.value) })} /></label>
        <button type="button" onClick={() => say('Sold to the highest bidder for 2 crore')}>Test voice</button>
      </div>
    </details>
  </div>
}

export function celebrate() {
  [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, 0.8 + i * 0.12, 0.3, 'triangle', 0.25))
}

export function champion() {
  [392, 392, 392, 523, 659, 784, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.18, i === 8 ? 1.2 : 0.22, 'sawtooth', 0.12))
}

// cha-ching when you press Place bid
document.addEventListener('click', event => {
  if (!event.target.closest?.('.auction-submit-button')) return
  unlock()
  tone(1568, 0, 0.08, 'square', 0.1)
  tone(2093, 0.07, 0.35, 'sine', 0.3)
  tone(2637, 0.07, 0.35, 'sine', 0.15)
  navigator.vibrate?.(40)
})

const KEY = 'kinora.timerSounds'

/** Whether the timers on this device play sounds; they do until it is turned off. */
export function timerSoundsOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off'
  } catch {
    return true
  }
}

export function setTimerSounds(isOn: boolean) {
  try {
    if (isOn) localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, 'off')
  } catch {
    // Without storage they stay on.
  }
}

/** Each sound's tones: when it begins and how long it lasts, in seconds, and how high it is. */
const SOUNDS = {
  beep: [[0, 0.09, 740]],
  start: [
    [0, 0.1, 880],
    [0.11, 0.4, 1319],
  ],
  end: [
    [0, 0.16, 988],
    [0.2, 0.16, 988],
    [0.4, 0.55, 659],
  ],
} as const
export type Sound = keyof typeof SOUNDS

/** A sound that could begin only this much later is no use any more. */
const LATE_MS = 500

let audio: AudioContext | undefined

/** Browsers play sound only after a tap: the one that starts the timer calls this. */
export function unlockSounds() {
  if (!timerSoundsOn() || typeof AudioContext === 'undefined') return
  try {
    audio ??= new AudioContext()
    audio.resume().catch(() => {})
  } catch {
    // Without sound the timer still has to start.
  }
}

export function playSound(sound: Sound) {
  if (!audio || !timerSoundsOn()) return
  if (audio.state === 'running') return play(audio, sound)
  // Just unlocked, or stopped by a call or by leaving the app. Sounds given to it now would all come at once later.
  const ready = audio
  const asked = Date.now()
  ready.resume().then(
    () => {
      if (Date.now() - asked < LATE_MS) play(ready, sound)
    },
    () => {},
  )
}

function play(audio: AudioContext, sound: Sound) {
  for (const [at, length, pitch] of SOUNDS[sound]) {
    const from = audio.currentTime + at
    const tone = audio.createOscillator()
    const volume = audio.createGain()
    tone.type = 'triangle'
    tone.frequency.value = pitch
    volume.gain.setValueAtTime(0, from)
    volume.gain.linearRampToValueAtTime(0.7, from + 0.01)
    volume.gain.setValueAtTime(0.7, from + length - 0.04)
    volume.gain.linearRampToValueAtTime(0, from + length)
    tone.connect(volume).connect(audio.destination)
    tone.start(from)
    tone.stop(from + length)
  }
}

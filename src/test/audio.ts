import { vi } from 'vitest'

/** Stands in for the browser's sound; each tone's pitch goes to what it returns. */
export function fakeAudio(state: AudioContextState = 'running') {
  const pitches: number[] = []
  const audio = {
    state,
    currentTime: 0,
    destination: {},
    resume: vi.fn(async () => {
      audio.state = 'running'
    }),
    createGain: () => ({
      gain: { setValueAtTime: () => {}, linearRampToValueAtTime: () => {} },
      connect: (to: unknown) => to,
    }),
    createOscillator: () => {
      const frequency = { value: 0 }
      return { frequency, type: '', connect: (to: unknown) => to, start: () => pitches.push(frequency.value), stop: () => {} }
    },
  }
  vi.stubGlobal('AudioContext', function () {
    return audio
  })
  return { audio, pitches }
}

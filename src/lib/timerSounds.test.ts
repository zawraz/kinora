import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { fakeAudio } from '../test/audio'

// Each test gets the module anew: it keeps the sound that was unlocked.
beforeEach(() => vi.resetModules())
afterEach(() => vi.unstubAllGlobals())

it('plays nothing before a tap has unlocked it', async () => {
  const { pitches } = fakeAudio()
  const { playSound, unlockSounds } = await import('./timerSounds')
  playSound('beep')
  expect(pitches).toEqual([])
  unlockSounds()
  playSound('beep')
  expect(pitches).toEqual([740])
})

it('has a different sound for the start and the end', async () => {
  const { pitches } = fakeAudio()
  const { playSound, unlockSounds } = await import('./timerSounds')
  unlockSounds()
  playSound('start')
  expect(pitches.splice(0)).toEqual([880, 1319])
  playSound('end')
  expect(pitches).toEqual([988, 988, 659])
})

it('is on until it is turned off on this device', async () => {
  const { pitches } = fakeAudio()
  const { playSound, setTimerSounds, timerSoundsOn, unlockSounds } = await import('./timerSounds')
  expect(timerSoundsOn()).toBe(true)
  unlockSounds()
  setTimerSounds(false)
  expect(timerSoundsOn()).toBe(false)
  playSound('end')
  expect(pitches).toEqual([])
  setTimerSounds(true)
  playSound('beep')
  expect(pitches).toEqual([740])
})

it('drops a sound that the browser was not ready for in time', async () => {
  const { audio, pitches } = fakeAudio()
  const { playSound, unlockSounds } = await import('./timerSounds')
  unlockSounds()
  const clock = vi.spyOn(Date, 'now').mockReturnValue(0)
  let wake = () => {}
  audio.state = 'suspended'
  audio.resume.mockImplementation(() => new Promise<void>((done) => (wake = done)))
  playSound('beep')
  clock.mockReturnValue(100)
  wake()
  await vi.waitFor(() => expect(pitches).toEqual([740]))
  playSound('end')
  clock.mockReturnValue(5000)
  wake()
  await new Promise((done) => setTimeout(done))
  expect(pitches).toEqual([740])
  clock.mockRestore()
})

it('lets the timers work where the browser has no sound', async () => {
  vi.stubGlobal('AudioContext', undefined)
  const { playSound, unlockSounds } = await import('./timerSounds')
  unlockSounds()
  expect(() => playSound('start')).not.toThrow()
})

it('lets the timers start where the browser refuses it', async () => {
  vi.stubGlobal('AudioContext', function () {
    throw new Error('no device')
  })
  const { playSound, unlockSounds } = await import('./timerSounds')
  expect(unlockSounds).not.toThrow()
  expect(() => playSound('start')).not.toThrow()
})

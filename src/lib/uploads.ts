import { ConvexError } from 'convex/values'
import type { FunctionArgs, FunctionReturnType } from 'convex/server'
import { useSyncExternalStore } from 'react'
import type { api } from '../../convex/_generated/api'
import type { Id } from '../../convex/_generated/dataModel'
import { MAX_RECORDING_SIZE } from '../../convex/model/recordings'
import { onScreenChange, trainingId } from './path'

type Attach = typeof api.recordings.attach
/** Why a video can't be sent, when trying again won't help. */
export type UploadProblem = Exclude<Extract<FunctionReturnType<Attach>, { problem: string }>['problem'], 'FILE_GONE'>

/** A video a client has chosen for an exercise, until it is their recording. */
export type Upload = {
  exerciseId: Id<'exercises'>
  clientId: Id<'users'>
  /** What the exercise is called. */
  name: string
  file: File
  /** Undefined while the browser hasn't read it, or can't. */
  seconds?: number
  question: string
  /** Being filled in, on its way, or stopped by something that trying again may get past. */
  state: 'draft' | 'sending' | 'failed'
  /** How many bytes are there. */
  sent: number
  /** The file is there whole, and is only not a recording yet. */
  storageId?: Id<'_storage'>
  problem: UploadProblem | null
  /** The exercise has left the plan, so that nothing there leads to the video. */
  isOutOfReach?: boolean
}

// Outside the components: it can take minutes, and until then the client goes on with the training.
// One for each exercise.
const uploads = new Map<string, Upload>()
let all: Upload[] = []
const listeners = new Set<() => void>()
const runs = new Map<string, Run>()
/** One attempt to send a video. */
type Run = { isCancelled: boolean; request?: XMLHttpRequest }

function set(exerciseId: string, next: Upload | null) {
  if (next) uploads.set(exerciseId, next)
  else uploads.delete(exerciseId)
  all = [...uploads.values()]
  // Only while there is something to lose, as it keeps the browser from resuming the page at once.
  if (all.length > 0) window.addEventListener('beforeunload', askFirst)
  else window.removeEventListener('beforeunload', askFirst)
  for (const listener of listeners) listener()
}

function change(exerciseId: string, fields: Partial<Upload>) {
  const upload = uploads.get(exerciseId)
  if (upload) set(exerciseId, { ...upload, ...fields })
}

const askFirst = (event: BeforeUnloadEvent) => event.preventDefault()

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

let stopWaiting = () => {}
/**
 * Runs `next`, a reload to a new version of the app, at once when there is no video to lose. Otherwise
 * after the last one, and not in the middle of something: once the page is hidden or another screen is
 * opened. Never under an open sheet, where something may be half written, and where choosing or filming
 * a video hides the page too, and in a training only with another screen: a set may be half entered.
 */
export function whenNoUploads(next: () => void) {
  stopWaiting()
  if (all.length === 0) return next()
  const go = () => {
    if (all.length > 0 || document.querySelector('dialog[open]')) return
    stopWaiting()
    next()
  }
  const whenHidden = () => {
    if (document.visibilityState === 'hidden' && trainingId(window.location.pathname) === null) go()
  }
  const stops = [
    subscribe(whenHidden),
    // Once the new screen is there, without the sheets of the one before.
    onScreenChange(() => setTimeout(go)),
    () => document.removeEventListener('visibilitychange', whenHidden),
  ]
  document.addEventListener('visibilitychange', whenHidden)
  stopWaiting = () => {
    stopWaiting = () => {}
    for (const stop of stops) stop()
  }
}

/** The video chosen for an exercise; undefined when there is none. */
export const useUpload = (exerciseId: string) => useSyncExternalStore(subscribe, () => uploads.get(exerciseId))

/** Every video on its way, of any exercise. */
export const useUploads = () => useSyncExternalStore(subscribe, () => all)

const MB = 1024 * 1024
/** The largest file, in megabytes. */
export const MAX_MB = MAX_RECORDING_SIZE / MB
/** A file's size in whole megabytes, rounded up: one just over the limit must not look as if it fitted. */
export const megabytes = (bytes: number) => Math.max(1, Math.ceil(bytes / MB))
/** How many of them are there, rounded down, but for the last ones. */
export const megabytesSent = ({ sent, file }: Upload) =>
  sent >= file.size ? megabytes(file.size) : Math.floor(sent / MB)

/** Some phones don't say what kind of a file it is. */
const TYPES: Record<string, string> = {
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  '3gp': 'video/3gpp',
  mkv: 'video/x-matroska',
}
const typeOf = ({ type, name }: File) => type || (TYPES[name.split('.').at(-1)!.toLowerCase()] ?? '')

/** What is wrong with a file, before anything is sent; null when nothing is. The server checks it again. */
export function fileProblem(file: File): 'NOT_A_VIDEO' | 'TOO_LARGE' | null {
  if (file.size === 0 || !typeOf(file).startsWith('video/')) return 'NOT_A_VIDEO'
  return file.size > MAX_RECORDING_SIZE ? 'TOO_LARGE' : null
}

/** Takes the video chosen for an exercise. Another one keeps the question already written. */
export function chooseVideo(about: Pick<Upload, 'exerciseId' | 'clientId' | 'name' | 'file'>) {
  const question = uploads.get(about.exerciseId)?.question ?? ''
  set(about.exerciseId, { ...about, question, state: 'draft', sent: 0, problem: null })
}

export const changeUpload = (exerciseId: string, fields: Partial<Pick<Upload, 'question' | 'seconds' | 'isOutOfReach'>>) =>
  change(exerciseId, fields)

/** Forgets the video and the question. */
export function discardUpload(exerciseId: string) {
  stop(exerciseId)
  set(exerciseId, null)
}

/** The same for every one, when the client signs out: the next person on the device has no use for them. */
export function discardUploads() {
  for (const { exerciseId } of all) discardUpload(exerciseId)
}

/** Stops sending. The video and the question stay, to be sent again or not. */
export function cancelUpload(exerciseId: string) {
  // When it was just becoming a recording, that one is deleted along with its file.
  if (stop(exerciseId)) change(exerciseId, { storageId: undefined })
  change(exerciseId, { state: 'draft', sent: 0 })
}

/** Whether there was anything to stop. */
function stop(exerciseId: string) {
  const run = runs.get(exerciseId)
  if (!run) return false
  runs.delete(exerciseId)
  run.isCancelled = true
  run.request?.abort()
  return true
}

/** The changes on the server that sending takes. */
type Server = {
  start: (args: FunctionArgs<typeof api.recordings.start>) => Promise<string>
  attach: (args: FunctionArgs<Attach>) => Promise<FunctionReturnType<Attach>>
  remove: (args: FunctionArgs<typeof api.recordings.remove>) => Promise<null>
}

/** Sends the video, or what is left to do of it after a failure. True once it is a recording. */
export async function sendUpload(exerciseId: string, server: Server): Promise<boolean> {
  const upload = uploads.get(exerciseId)
  if (!upload || upload.state === 'sending') return false
  const { file, question, seconds } = upload
  const run: Run = { isCancelled: false }
  runs.set(exerciseId, run)
  change(exerciseId, { state: 'sending', sent: upload.storageId ? file.size : 0, problem: null })
  const end = (fields: Partial<Upload>) => {
    if (run.isCancelled) return false
    runs.delete(exerciseId)
    change(exerciseId, fields)
    return false
  }
  try {
    let { storageId } = upload
    if (!storageId) {
      const url = await server.start({ exerciseId: upload.exerciseId })
      if (run.isCancelled) return false
      storageId = await post(url, file, run, (sent) => change(exerciseId, { sent }))
      if (run.isCancelled) return false
      change(exerciseId, { storageId, sent: file.size })
    }
    const answer = await server.attach({
      exerciseId: upload.exerciseId,
      storageId,
      question,
      ...(seconds !== undefined && { seconds }),
    })
    if (answer.id !== undefined) {
      if (run.isCancelled) {
        try {
          await server.remove({ id: answer.id })
        } catch (error) {
          // It is among their recordings, so it must not look as if it could still be sent.
          console.error('Deleting a cancelled recording failed:', error)
          if (!runs.has(exerciseId) && uploads.get(exerciseId)?.file === file) set(exerciseId, null)
        }
        return false
      }
      runs.delete(exerciseId)
      set(exerciseId, null)
      return true
    }
    // The file has to be sent again: the server deletes one it refuses.
    if (answer.problem === 'FILE_GONE') return end({ state: 'failed', storageId: undefined, sent: 0 })
    return end({ state: 'draft', storageId: undefined, sent: 0, problem: answer.problem })
  } catch (error) {
    const problem = problemOf(error)
    if (problem) return end({ state: 'draft', sent: 0, problem })
    if (!run.isCancelled) console.error('Sending a recording failed:', error)
    return end({ state: 'failed' })
  }
}

/** What refused to give an address for the file, in the words `attach` has for it. */
function problemOf(error: unknown): UploadProblem | null {
  const code = error instanceof ConvexError ? (error.data as { code?: string }).code : undefined
  if (code === 'NO_COACH' || code === 'PLACES_USED') return code
  return code === 'EXERCISE_NOT_FOUND' || code === 'TRAINING_NOT_FOUND' ? 'EXERCISE_GONE' : null
}

/** Convex stops an upload after two minutes; a connection that went silent wouldn't say anything. */
const TIMEOUT = 130_000

/** `fetch` doesn't tell how much has been sent. */
function post(url: string, file: File, run: Run, onSent: (sent: number) => void): Promise<Id<'_storage'>> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest()
    run.request = request
    request.open('POST', url)
    request.timeout = TIMEOUT
    request.setRequestHeader('Content-Type', typeOf(file))
    request.upload.onprogress = ({ loaded }) => {
      if (!run.isCancelled) onSent(Math.min(loaded, file.size))
    }
    request.onload = () => {
      try {
        if (request.status !== 200) throw new Error(`The storage answered ${request.status}`)
        resolve((JSON.parse(request.responseText) as { storageId: Id<'_storage'> }).storageId)
      } catch (error) {
        reject(error)
      }
    }
    request.onerror = () => reject(new Error('The connection broke'))
    request.ontimeout = () => reject(new Error('It took too long'))
    request.onabort = () => reject(new Error('Cancelled'))
    request.send(file)
  })
}

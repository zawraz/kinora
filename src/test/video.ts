import { act } from '@testing-library/react'
import { vi } from 'vitest'

/** Gives jsdom videos that play at once, and addresses for files. Undone with `vi.unstubAllGlobals()` and `vi.restoreAllMocks()`. */
export function setVideos({ width = 640, play = () => Promise.resolve() }: { width?: number; play?: () => Promise<void> } = {}) {
  URL.createObjectURL = (file) => `blob:${(file as File).name}`
  URL.revokeObjectURL = () => {}
  vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(width)
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {})
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (this: HTMLMediaElement) {
    queueMicrotask(() => act(() => void this.dispatchEvent(new Event('playing'))))
    return play()
  })
}

/** Stands in for the browser's requests; `last()` is the newest one, which a test answers. */
export class FakeRequest {
  static all: FakeRequest[] = []
  static last = () => FakeRequest.all.at(-1)!
  upload: { onprogress?: (event: { loaded: number }) => void } = {}
  headers: Record<string, string> = {}
  status = 0
  responseText = ''
  timeout = 0
  isAborted = false
  url = ''
  body?: File
  onload?: () => void
  onerror?: () => void
  ontimeout?: () => void
  onabort?: () => void
  constructor() {
    FakeRequest.all.push(this)
  }
  open(_method: string, url: string) {
    this.url = url
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value
  }
  send(body: File) {
    this.body = body
  }
  abort() {
    this.isAborted = true
    this.onabort?.()
  }
  progress = (loaded: number) => act(() => this.upload.onprogress?.({ loaded }))
  fail = () => act(async () => this.onerror?.())
  answer = (storageId: string, status = 200) =>
    act(async () => {
      this.status = status
      this.responseText = JSON.stringify({ storageId })
      this.onload?.()
    })
}

/** A file of a size, without the memory for it. */
export function fileOf(megabytes: number, name = 'przysiad.mp4', type = 'video/mp4') {
  const file = new File(['x'], name, { type })
  Object.defineProperty(file, 'size', { value: megabytes * 1024 * 1024 })
  return file
}

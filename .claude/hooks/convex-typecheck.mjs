// Stop hook: type-checks convex/ when Claude finishes a turn that leaves changed TypeScript there.
// The Convex plugin has the same check, but on Windows it can't start node_modules/.bin/tsc and
// skips it silently. Elsewhere the plugin's check works, so this one stays out of the way.
// Exit 2 sends the errors back to Claude to fix; exit 1 only shows a warning.

import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

if (process.platform !== 'win32') process.exit(0)

// Already sent back once this turn: let Claude stop rather than loop.
if (JSON.parse(readFileSync(0, 'utf8') || '{}').stop_hook_active) process.exit(0)

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const run = (file, args) => spawnSync(file, args, { cwd: root, encoding: 'utf8', timeout: 90_000, windowsHide: true })
const warn = (message) => {
  console.error(`convex type-check did not run: ${message}`)
  process.exit(1)
}

const git = run('git', ['status', '--porcelain', '-uall', '--', 'convex'])
if (git.status !== 0) warn(git.error?.message ?? git.stderr)
const changed = git.stdout.split('\n').some((line) => /\.tsx?"?$/.test(line.trim()) && !line.includes('convex/_generated/'))
if (!changed) process.exit(0)

const tsc = run(process.execPath, [join(root, 'node_modules', 'typescript', 'bin', 'tsc'), '--noEmit', '-p', 'convex'])
if (tsc.status === 0) process.exit(0)

const output = `${tsc.stdout ?? ''}${tsc.stderr ?? ''}`.trim()
if (!/error TS\d+/.test(output)) warn(tsc.error?.message ?? output)
console.error(`Type errors in convex/. Fix them before finishing:\n${output.split('\n').slice(0, 40).join('\n')}`)
process.exit(2)

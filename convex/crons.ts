import { cronJobs } from 'convex/server'
import { internal } from './_generated/api'

// The first ones only delete what is due by then, in batches, so one that failed or was late goes on at the next run.
const crons = cronJobs()
crons.interval('delete recordings after 30 days', { hours: 1 }, internal.recordings.deleteExpired, {})
crons.interval('delete files no recording has', { hours: 6 }, internal.recordings.deleteUnusedFiles, { cursor: null })
crons.interval('go on deleting the data of deleted accounts', { hours: 1 }, internal.accounts.resumeDeletions, {})
// At every full hour, as somewhere it may be the hour when the report is asked for.
crons.cron('tell clients that their report is due', '0 * * * *', internal.reports.tellDue, { cursor: null })
export default crons

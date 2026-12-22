/**
 * SomniBand - sleep-interval controller, independent of sensors and UI.
 * Status values: waiting | sleeping | awake | ringing | stopped.
 * ONLY verified sleep intervals count. Before first detected sleep, time is ignored.
 * Vibration timeline is a plan; the caller must still deliver each pulse while running.
 */
const MIN = 60000
export const PATTERNS = {
  doux: [{ offsetMs: 0, mode: 'short' }, { offsetMs: 650, mode: 'short' }],
  double: [{ offsetMs: 0, mode: 'short' }, { offsetMs: 500, mode: 'long' }],
  long: [{ offsetMs: 0, mode: 'long' }],
  intense: [{ offsetMs: 0, mode: 'long' }, { offsetMs: 1100, mode: 'long' }, { offsetMs: 2200, mode: 'long' }]
}
export const DEFAULT_SETTINGS = Object.freeze({ goalMinutes: 480, pattern: 'double', repeats: 3, repeatIntervalMinutes: 2 })
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x))
export function normalizeSettings(options = {}) {
  const goalMinutes = Number(options.goalMinutes)
  const repeats = Number(options.repeats)
  const repeatIntervalMinutes = Number(options.repeatIntervalMinutes)
  return {
    goalMinutes: Number.isFinite(goalMinutes) ? clamp(Math.round(goalMinutes / 15) * 15, 240, 720) : 480,
    pattern: Object.prototype.hasOwnProperty.call(PATTERNS, options.pattern) ? options.pattern : 'double',
    repeats: Number.isFinite(repeats) ? clamp(Math.round(repeats), 1, 10) : 3,
    repeatIntervalMinutes: [1, 2, 5, 10].includes(repeatIntervalMinutes) ? repeatIntervalMinutes : 2
  }
}
export function createSession(settings = DEFAULT_SETTINGS) {
  return { settings: normalizeSettings(settings), status: 'waiting', firstSleepAtMs: null,
    lastEndMs: null, sleepMs: 0, awakeMs: 0, reachedAtMs: null, stoppedAtMs: null }
}
export function ingestInterval(session, interval) {
  if (!session || !interval || !['sleep', 'awake', 'unknown'].includes(interval.state)) throw new Error('Invalid sleep interval')
  const { startMs, endMs, state } = interval
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) throw new Error('Invalid interval timestamps')
  if (session.lastEndMs !== null && startMs < session.lastEndMs) throw new Error('Overlapping interval')
  if (['ringing', 'stopped'].includes(session.status)) return session
  session.lastEndMs = endMs
  if (state === 'sleep') {
    if (session.firstSleepAtMs === null) session.firstSleepAtMs = startMs
    const target = session.settings.goalMinutes * MIN
    const remainder = target - session.sleepMs
    const length = endMs - startMs
    if (length >= remainder) {
      session.reachedAtMs = startMs + remainder
      session.sleepMs = target
      session.status = 'ringing'
    } else {
      session.sleepMs += length
      session.status = 'sleeping'
    }
  } else if (state === 'awake' && session.firstSleepAtMs !== null) {
    session.awakeMs += endMs - startMs
    session.status = 'awake'
  } else if (state === 'unknown' && session.firstSleepAtMs !== null) {
    session.status = 'awake' // unknown intervals do not count as sleep
  }
  return session
}
export function stopAlarm(session, atMs) {
  if (session.status === 'ringing') {
    session.status = 'stopped'
    session.stoppedAtMs = Number.isFinite(atMs) ? atMs : Date.now()
  }
  return session
}
export function planVibrations(reachedAtMs, settings) {
  if (!Number.isFinite(reachedAtMs)) throw new Error('Invalid wake time')
  const cfg = normalizeSettings(settings)
  const result = []
  for (let repeat = 0; repeat < cfg.repeats; repeat++) {
    const cycleAt = reachedAtMs + repeat * cfg.repeatIntervalMinutes * MIN
    for (const pulse of PATTERNS[cfg.pattern]) {
      result.push({ atMs: cycleAt + pulse.offsetMs, mode: pulse.mode, cycle: repeat + 1 })
    }
  }
  return result
}
export function getProgress(session) {
  const goalMs = session.settings.goalMinutes * MIN
  return { sleepMinutes: session.sleepMs / MIN, awakeMinutes: session.awakeMs / MIN,
    remainingMinutes: Math.max(0, (goalMs - session.sleepMs) / MIN), progress: Math.min(1, session.sleepMs / goalMs),
    startedAtMs: session.firstSleepAtMs, reachedAtMs: session.reachedAtMs, status: session.status }
}

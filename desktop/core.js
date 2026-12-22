// Generated from watch core - offline desktop works with file://
(function () {
/**
 * SomniBand - sleep-interval controller, independent of sensors and UI.
 * Status values: waiting | sleeping | awake | ringing | stopped.
 * ONLY verified sleep intervals count. Before first detected sleep, time is ignored.
 * Vibration timeline is a plan; the caller must still deliver each pulse while running.
 */
const MIN = 60000
const PATTERNS = {
  doux: [{ offsetMs: 0, mode: 'short' }, { offsetMs: 650, mode: 'short' }],
  double: [{ offsetMs: 0, mode: 'short' }, { offsetMs: 500, mode: 'long' }],
  long: [{ offsetMs: 0, mode: 'long' }],
  intense: [{ offsetMs: 0, mode: 'long' }, { offsetMs: 1100, mode: 'long' }, { offsetMs: 2200, mode: 'long' }]
}
const DEFAULT_SETTINGS = Object.freeze({ goalMinutes: 480, pattern: 'double', repeats: 3, repeatIntervalMinutes: 2 })
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x))
function normalizeSettings(options = {}) {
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
function createSession(settings = DEFAULT_SETTINGS) {
  return { settings: normalizeSettings(settings), status: 'waiting', firstSleepAtMs: null,
    lastEndMs: null, sleepMs: 0, awakeMs: 0, reachedAtMs: null, stoppedAtMs: null }
}
function ingestInterval(session, interval) {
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
function stopAlarm(session, atMs) {
  if (session.status === 'ringing') {
    session.status = 'stopped'
    session.stoppedAtMs = Number.isFinite(atMs) ? atMs : Date.now()
  }
  return session
}
function planVibrations(reachedAtMs, settings) {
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
function getProgress(session) {
  const goalMs = session.settings.goalMinutes * MIN
  return { sleepMinutes: session.sleepMs / MIN, awakeMinutes: session.awakeMs / MIN,
    remainingMinutes: Math.max(0, (goalMs - session.sleepMs) / MIN), progress: Math.min(1, session.sleepMs / goalMs),
    startedAtMs: session.firstSleepAtMs, reachedAtMs: session.reachedAtMs, status: session.status }
}

/**
 * Xiaomi native sleep record adapter — NOT a watch-side live subscription.
 * Data model: com.xiaomi.sleep_state.delta in Xiaomi Mi Health open-platform
 * sample data, not access to Band 10 internal sleep processor.
 * The code intentionally fails closed instead of guessing sleep from motion.
 * Source: https://dev.mi.com/xiaomihyperos/documentation/detail?pId=2329
 * This is for AFTER-SYNC records, not a guaranteed during-sleep feed.
 */
const NATIVE_SLEEP_DATA_TYPE = 'com.xiaomi.sleep_state.delta'
const LIVE_NATIVE_PROVIDER_AVAILABLE = false

function xiaomiStageToState(stage) {
  if (!Number.isInteger(stage)) throw new Error('Invalid Xiaomi sleep stage')
  // Official health-cloud sleep_state.delta mapping (not Android client-SDK mapping):
  // 0 not asleep; 1 unknown; 2 deep; 3 light; 4 REM; 5 awake; 6 mobile tracking.
  if (stage === 2 || stage === 3 || stage === 4) return 'sleep'
  if (stage === 0 || stage === 5) return 'awake'
  if (stage === 1 || stage === 6) return 'unknown'
  throw new Error('Undocumented Xiaomi sleep stage: ' + stage)
}

function parseXiaomiSleepPoint(point) {
  if (!point || point.dataTypeName !== NATIVE_SLEEP_DATA_TYPE)
    throw new Error('Not a Xiaomi sleep_state.delta record')
  if (!Number.isFinite(point.startTime) || !Number.isFinite(point.endTime) || point.endTime <= point.startTime)
    throw new Error('Invalid Xiaomi sleep record times')
  const vals = point.value
  if (!Array.isArray(vals)) throw new Error('Missing Xiaomi sleep_state value')
  const raw = vals.find(v => v && v.fieldName === 'sleep_state')
  if (!raw || !Number.isInteger(raw.integerValue)) throw new Error('Missing Xiaomi sleep_state integer')
  return { state: xiaomiStageToState(raw.integerValue), startMs: point.startTime,
    endMs: point.endTime, xiaomiStage: raw.integerValue, source: 'xiaomi_health_record' }
}

function parseXiaomiSleepReport(report) {
  // Xiaomi health-record 'subData' format; record syncing may happen after waking.
  const container = report && report.subData && report.subData[NATIVE_SLEEP_DATA_TYPE]
  const points = container && container.dataPoints
  if (!Array.isArray(points)) throw new Error('No Xiaomi native stage timeline')
  const intervals = points.map(parseXiaomiSleepPoint).sort((a, b) => a.startMs - b.startMs)
  for (let i = 1; i < intervals.length; i++) {
    if (intervals[i].startMs < intervals[i-1].endMs) throw new Error('Overlapping Xiaomi sleep records')
  }
  return intervals
}

function subscribeToLiveXiaomiSleep() {
  // There is currently no documented Vela Band 10 method to implement this.
  // Must never silently substitute the accelerometer or use stale/synced history.
  throw new Error('Real-time Xiaomi sleep state unavailable via public Band 10 Vela API')
}

window.SomniCore = {createSession,ingestInterval,stopAlarm,planVibrations,getProgress,normalizeSettings,PATTERNS,NATIVE_SLEEP_DATA_TYPE,LIVE_NATIVE_PROVIDER_AVAILABLE,xiaomiStageToState,parseXiaomiSleepPoint,parseXiaomiSleepReport,subscribeToLiveXiaomiSleep};
})();

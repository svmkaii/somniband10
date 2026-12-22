/**
 * Xiaomi native sleep record adapter — NOT a watch-side live subscription.
 * Data model: com.xiaomi.sleep_state.delta in Xiaomi Mi Health open-platform
 * sample data, not access to Band 10 internal sleep processor.
 * The code intentionally fails closed instead of guessing sleep from motion.
 * Source: https://dev.mi.com/xiaomihyperos/documentation/detail?pId=2329
 * This is for AFTER-SYNC records, not a guaranteed during-sleep feed.
 */
export const NATIVE_SLEEP_DATA_TYPE = 'com.xiaomi.sleep_state.delta'
export const LIVE_NATIVE_PROVIDER_AVAILABLE = false

export function xiaomiStageToState(stage) {
  if (!Number.isInteger(stage)) throw new Error('Invalid Xiaomi sleep stage')
  // Official health-cloud sleep_state.delta mapping (not Android client-SDK mapping):
  // 0 not asleep; 1 unknown; 2 deep; 3 light; 4 REM; 5 awake; 6 mobile tracking.
  if (stage === 2 || stage === 3 || stage === 4) return 'sleep'
  if (stage === 0 || stage === 5) return 'awake'
  if (stage === 1 || stage === 6) return 'unknown'
  throw new Error('Undocumented Xiaomi sleep stage: ' + stage)
}

export function parseXiaomiSleepPoint(point) {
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

export function parseXiaomiSleepReport(report) {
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

export function subscribeToLiveXiaomiSleep() {
  // There is currently no documented Vela Band 10 method to implement this.
  // Must never silently substitute the accelerometer or use stale/synced history.
  throw new Error('Real-time Xiaomi sleep state unavailable via public Band 10 Vela API')
}

/*
 * SomniBand 10: moteur pur (sans accès capteurs), ES module.
 * Episodes: {startMs, endMs, state: 'sleep' | 'awake'}.
 * Contrat: segments non chevauchants et triés; les trous ne comptent jamais.
 * Les mesures sont des ESTIMATIONS, pas des diagnostics médicaux.
 */
export function summarize(episodes, goalMinutes) {
  if (!Number.isFinite(goalMinutes) || goalMinutes <= 0) {
    throw new Error('Invalid positive goalMinutes')
  }
  if (!Array.isArray(episodes)) throw new Error('Episodes must be an array')
  let previousEnd = -Infinity
  let sleepMs = 0
  let awakeMs = 0
  let wakeAtMs = null
  const targetMs = goalMinutes * 60000
  for (const e of episodes) {
    if (!Number.isFinite(e.startMs) || !Number.isFinite(e.endMs) || e.endMs <= e.startMs) {
      throw new Error('Invalid episode timestamps')
    }
    if (e.startMs < previousEnd) throw new Error('Unordered or overlapping episodes')
    if (e.state !== 'sleep' && e.state !== 'awake') throw new Error('Unknown state')
    previousEnd = e.endMs
    const elapsed = e.endMs - e.startMs
    if (e.state === 'awake') { awakeMs += elapsed; continue }
    if (wakeAtMs === null && sleepMs + elapsed >= targetMs) {
      wakeAtMs = e.startMs + (targetMs - sleepMs)
    }
    sleepMs += elapsed
  }
  return {
    sleepMinutes: sleepMs / 60000,
    awakeMinutes: awakeMs / 60000,
    goalMinutes,
    remainingMinutes: Math.max(0, (targetMs - sleepMs) / 60000),
    reached: sleepMs >= targetMs,
    wakeAtMs
  }
}

export function clock(ms) {
  const d = new Date(ms)
  const h = String(d.getHours()).padStart(2, '0')
  const m = String(d.getMinutes()).padStart(2, '0')
  return h + ':' + m
}

export function planFallbackAlarm(startMs, sleepGoalMinutes, extraAwakeMinutes, maxWakeMs) {
  if (!Number.isFinite(startMs) || !Number.isFinite(sleepGoalMinutes) || sleepGoalMinutes <= 0) {
    throw new Error('Invalid input')
  }
  if (!Number.isFinite(extraAwakeMinutes) || extraAwakeMinutes < 0) throw new Error('Invalid extra awake')
  if (!Number.isFinite(maxWakeMs) || maxWakeMs <= startMs) throw new Error('Invalid hard limit')
  const proposed = startMs + (sleepGoalMinutes + extraAwakeMinutes) * 60000
  return Math.min(proposed, maxWakeMs)
}

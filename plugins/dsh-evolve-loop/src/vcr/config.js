import { performance } from 'node:perf_hooks'
const factors = {
  native: [], full: ['abi','ecl','rme'],
  'without-abi': ['ecl','rme'], 'without-ecl': ['abi','rme'], 'without-rme': ['abi','ecl'],
}
export const mode = process.env.VCR_MODE ?? 'full'
if (!Object.hasOwn(factors, mode)) throw Error('Unknown VCR_MODE: '+mode)
export const enabled = name => factors[mode].includes(name)
const report = new Set()

export function optional(fn, fallback) {
  if (mode === 'native') return fallback
  const start = performance.now()
  const cpu = process.cpuUsage()
  try { return fn() }
  catch (e) {
    const message = String(e.message)
    if (!report.has(message)) { report.add(message); console.error('[VCR] '+message) }
    return fallback
  } finally {
    cost.wallMs += performance.now()-start
    const used = process.cpuUsage(cpu)
    cost.cpuMicros += used.user+used.system
  }
}
export const cost = { wallMs:0, cpuMicros:0, extraModelRequests:0, addedPromptBytes:0, addedPromptTokenEstimate:0 }

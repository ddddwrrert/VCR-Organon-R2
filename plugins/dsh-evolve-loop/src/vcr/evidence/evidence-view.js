import { mode, enabled, optional, cost } from '../config.js'
import { event, currentScores } from '../evidence/event-store.js'
import { effectiveKnowledge } from '../learning/knowledge-store.js'
import { verifiedHistory } from './evaluation-version.js'
export function context(task,query='') {
  return optional(()=>{
    const history = verifiedHistory(task)
    const scores=[...currentScores(history).values()]
    const hypotheses=enabled('abi')?history.filter(e=>e.type==='hypothesis').slice(-3).map(h=>({
      ...h, outcomes:scores.filter(e=>e.hypothesis===h.seq).map(e=>({candidate:e.candidate,version:e.version,
        official:e.official, change:e.measuredChange, judge:e.judge}))
    })):[]
    const outcomes=enabled('rme')?Object.values(Object.groupBy(scores.filter(x=>x.exposure),x=>JSON.stringify(x.exposure.versions))).map(g=>({
      versions:g[0].exposure.versions, observations:g.length,
      official:g.filter(x=>x.official).length, gains:g.map(x=>x.measuredChange).filter(Number.isFinite),
      candidateWallMs:g.reduce((n,x)=>n+(x.exposure.wallMs??0),0),
      noncausal:true
    })):[]
    return {mode,hypotheses,knowledge:enabled('ecl')?effectiveKnowledge(history,query):[],
      providerExposure: enabled('rme') ? history.filter(e=>e.type==='provider').slice(-25) : [],
      meta:enabled('rme')?history.filter(e=>e.type==='meta').slice(-6).map(({source,...e})=>e):[],
      outcomes,resource:{...cost}}
  },undefined)
}
export function populationUpdated(task, rows) {
  optional(()=>event(task,'population',{rows:rows.map(({id,parent,fitness,survival})=>({id,parent,fitness,survival}))}))
}

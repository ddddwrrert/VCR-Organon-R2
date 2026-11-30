import { verifiedHistory } from '../evidence/evaluation-version.js'
import { enabled } from '../config.js'
import { event, currentScores } from '../evidence/event-store.js'
import { excerpt, words } from '../shared.js'
export function effectiveKnowledge(history, query) {
  const scores=currentScores(history)
  const latest=new Map(history.filter(e=>e.type==='knowledge').map(e=>[e.key,e]))
  const relevant=words(query)
  return [...latest.values()].filter(e=>e.sources.every(x=>scores.get(x.candidate)?.version===x.version))
    .map(e=>({e, rank:[...words(e.condition+' '+e.claim)].filter(x=>relevant.has(x)).length}))
    .filter(x=>!relevant.size || x.rank>0).sort((a,b)=>b.rank-a.rank||b.e.seq-a.e.seq)
    .slice(0,3).map(x=>x.e)
}
export function knowledge(task,args) {
  if (!enabled('ecl')) throw Error('ECL is disabled')
  const history=verifiedHistory(task), scores=currentScores(history)
  if (!args.key?.trim() || !args.claim?.trim() || !args.condition?.trim() ||
      !args.uncertainty?.trim() || !args.support?.length) throw Error('A testable claim, applicability, uncertainty and support are required')
  const sources=[]
  for (const [role,ids] of [['support',args.support],['counter',args.counter??[]]]) {
    for (const candidate of ids) {
      const fact=scores.get(candidate)
      if (!fact?.official) throw Error('No official evidence for '+candidate)
      if (sources.some(x=>x.candidate===candidate)) throw Error('Duplicate evidence citation: '+candidate)
      sources.push({candidate,version:fact.version,role})
    }
  }
  return event(task,'knowledge',{key:excerpt(args.key,100), claim:excerpt(args.claim),
    condition:excerpt(args.condition), uncertainty:excerpt(args.uncertainty), sources,
    revises:history.findLast(e=>e.type==='knowledge'&&e.key===args.key)?.seq},history)
}

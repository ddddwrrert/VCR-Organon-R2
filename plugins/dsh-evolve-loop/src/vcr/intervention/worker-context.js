import { verifiedHistory } from '../evidence/evaluation-version.js'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { enabled, optional, cost } from '../config.js'
import { event, currentScores } from '../evidence/event-store.js'
import { digest, id, excerpt } from '../shared.js'
import { effectiveKnowledge } from '../learning/knowledge-store.js'
export function proposal(task, args) {
  if (!enabled('abi')) throw Error('ABI is disabled')
  const {bottleneck, hypothesis, direction, expected, evidence, parent, reference}=args
  for (const value of [bottleneck,hypothesis,direction,expected]) {
    if (typeof value!=='string' || !value.trim()) throw Error('Provide bottleneck, hypothesis, direction and expected outcome')
  }
  if (parent && !id.test(parent)) throw Error('Invalid parent')
  const history=verifiedHistory(task)
  const scores=currentScores(history)
  if(reference&&!scores.get(reference)?.official) throw Error('Reference needs an official candidate ID')
  const supporting=(evidence??[]).map(candidate=>{
    const fact=scores.get(candidate)
    if (!fact?.official) throw Error('No official evidence for '+candidate)
    return {candidate,version:fact.version}
  })
  return event(task,'hypothesis',{bottleneck:excerpt(bottleneck),hypothesis:excerpt(hypothesis),
    direction:excerpt(direction),expected:excerpt(expected),parent,reference,supporting},history)
}
export function allocated(task,candidate,parent) {
  optional(()=>event(task,'allocated',{candidate,parent}))
}
export function workerPrompt(task,candidate,prompt,reference) {
  return optional(()=>{
    const history=verifiedHistory(task)
    const allocation=history.findLast(e=>e.type==='allocated'&&e.candidate===candidate)
    const valid=currentScores(history)
    const hypothesis=enabled('abi')&&history.findLast(e=>e.type==='hypothesis'&&(!e.parent||e.parent===allocation?.parent)
      &&e.supporting.every(x=>valid.get(x.candidate)?.version===x.version))
    const notes=enabled('ecl')?effectiveKnowledge(history,prompt+' '+(hypothesis?.direction??'')):[]
    const lines=[]
    if(hypothesis) lines.push('Agent provisional hypothesis: '+hypothesis.hypothesis+' | Bottleneck: '+hypothesis.bottleneck+
      ' | Proposed direction: '+hypothesis.direction+' | Expected: '+hypothesis.expected+
      '. Independently accept, rebut or revise this proposal. Choose a local, combined, or full redesign when justified.')
    if(notes.length) lines.push('Conditional prior observations: '+notes.map(e=>e.claim+' [when '+e.condition+
      '; uncertainty '+e.uncertainty+']').join(' | '))
    let referenceId
    reference ??= hypothesis?.reference
    if(enabled('ecl')&&id.test(reference??'')&&valid.get(reference)?.official) {
      referenceId=reference
      const settings=JSON.parse(readFileSync(join(task,'task.json'),'utf8'))
      const source=readFileSync(join(task,'run','candidates',referenceId,settings.program),'utf8')
      const provided = digest(source) === valid.get(referenceId).source ? excerpt(source,1800) : ''
      if (!provided) referenceId = undefined
      if (referenceId) lines.push('Optional second-reference snippet '+referenceId+' (first '+provided.length+' characters). Use it only if useful and record the ideas you actually used.\n'+provided)
    }
    if(enabled('abi')||enabled('ecl')) lines.push('After editing, optionally append a one-line VCR: JSON object with decision (accept/rebut/revise), scope (local/combined/redesign), reason, and ideas (array of {source,idea}). Cite actual candidate IDs. Report uncertainty and keep your own design judgment.')
    if(!lines.length) return prompt
    const added='\n\n'+lines.join('\n')
    event(task,'worker-input',{candidate,parent:allocation?.parent,reference:referenceId,
      hypothesis:hypothesis?.seq,knowledge:notes.map(e=>e.seq),promptSha256:digest(prompt+added)},history)
    cost.addedPromptBytes+=Buffer.byteLength(added)
    cost.addedPromptTokenEstimate+=Math.ceil(Buffer.byteLength(added)/4)
    return prompt+added
  },prompt)
}
export function workerResult(task,candidate,outcome) {
  if(!enabled('abi')&&!enabled('ecl')) return
  optional(()=>{
    const payload=outcome.text.match(/^VCR:\s*(\{[^\n]*\})\s*$/m)?.[1]
    let note={}
    try { if(payload) note=JSON.parse(payload) } catch {}
    const ideas=Array.isArray(note.ideas)?note.ideas.filter(x=>id.test(x?.source)&&typeof x.idea==='string')
      .slice(0,8).map(x=>({source:x.source,idea:excerpt(x.idea),basis:'Worker reported'})):[]
    event(task,'worker-output',{candidate,stopReason:outcome.stopReason,
      decision:enabled('abi')&&['accept','rebut','revise'].includes(note.decision)?note.decision:undefined,
      scope:enabled('abi')&&['local','combined','redesign'].includes(note.scope)?note.scope:undefined,
      reason:excerpt(note.reason),ideas:enabled('ecl')?ideas:[]})
  })
}

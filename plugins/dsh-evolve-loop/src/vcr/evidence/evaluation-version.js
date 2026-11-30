import { mkdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { enabled, optional } from '../config.js'
import { records, event, currentScores } from '../evidence/event-store.js'
import { digest, id } from '../shared.js'
export function scoreFile(task,candidate) { return join(task,'run','evals',candidate+'.json') }
export function score(task,candidate,fitness,exposure,receipt) {
  if(!id.test(candidate)) return
  return optional(()=>{
    const history=records(task)
    const known=currentScores(history)
    const prev=known.get(candidate)
    const settings=JSON.parse(readFileSync(join(task,'task.json'),'utf8'))
    const program = join(task,'run','candidates',candidate,settings.program)
    const source = existsSync(program) ? digest(readFileSync(program)) : null
    const file=scoreFile(task,candidate)
    let result
    try { result = JSON.parse(readFileSync(file,'utf8')) } catch { result = null }
    const evaluation=result?digest(JSON.stringify(result)):null
    const official=receipt?.source===source&&receipt?.evaluation===evaluation&&result?.fitness===fitness&&!Object.hasOwn(result.metrics??{},'error')&&!Object.hasOwn(result,'error')&&!result.metrics?.timeout&&!result.timeout&&result.metrics?.judge_result!=='INTERNAL_ERROR'
    if(prev?.evaluation===evaluation&&prev?.source===source&&prev?.fitness===fitness&&prev?.official===official) return prev
    const version=(prev?.version??0)+1
    if(result){
      const dir=join(task,'run','vcr','evaluations')
      mkdirSync(dir,{recursive:true})
      writeFileSync(join(dir,candidate+'-v'+version+'.json'),JSON.stringify(result))
    }
    const worker=history.findLast(e=>e.type==='worker-input'&&e.candidate===candidate)
    const output = history.findLast(e=>e.type==='worker-output'&&e.candidate===candidate)
    const parent=history.findLast(e=>e.type==='allocated'&&e.candidate===candidate)?.parent
    const prior=known.get(parent)
    const row=event(task,'score',{candidate,version,source,evaluation,official,fitness,parent,
      judge:result?.metrics?.judge_result,hypothesis:worker?.hypothesis,
      workerInput:worker?.seq,workerOutput:output?.seq,parentVersion:prior?.version,
      measuredChange:official&&prior?.official?fitness-prior.fitness:undefined,exposure},history)
    if(prev&&enabled('ecl')) {
      const affected=history.filter(e=>e.type==='knowledge'&&e.sources.some(x=>x.candidate===candidate&&x.version===prev.version))
      if(affected.length) event(task,'knowledge-invalidated',{candidate,oldVersion:prev.version,newVersion:version,affected:affected.map(e=>e.seq)})
    }
    return row
  })
}


export function verifiedHistory(task) {
  const history = records(task)
  const settingsPath = join(task, 'task.json')
  if (!history.length || !existsSync(settingsPath)) return history
  const { program } = JSON.parse(readFileSync(settingsPath, 'utf8'))
  let changed = false
  for (const [candidate, prior] of currentScores(history)) {
    if (!prior.official) continue
    const code = join(task, 'run', 'candidates', candidate, program)
    let result
    try { result = JSON.parse(readFileSync(scoreFile(task, candidate), 'utf8')) } catch {}
    if (result == null || digest(JSON.stringify(result)) !== prior.evaluation ||
        !existsSync(code) || digest(readFileSync(code)) !== prior.source) {
      changed = Boolean(score(task, candidate, prior.fitness, prior.exposure)) || changed
    }
  }
  return changed ? records(task) : history
}

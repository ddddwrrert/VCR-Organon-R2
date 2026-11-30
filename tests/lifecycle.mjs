import assert from 'node:assert/strict'
import { mkdtempSync,mkdirSync,readFileSync,writeFileSync,existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import Tools from '@deepseek-ai/dsh-tools'
import Subprocess from '@deepseek-ai/dsh-subprocess-local'
import DynamicRunner from '@deepseek-ai/dsh-cordis-host-runner'
import * as runtime from '../plugins/dsh-evolve-loop/src/index.js'

const root=mkdtempSync(join(tmpdir(),'vcr-lifecycle-'))
mkdirSync(join(root,'evaluator'))
writeFileSync(join(root,'task.json'),JSON.stringify({program:'solution.txt',timeout:10,max_retries:0}))
writeFileSync(join(root,'statement.md'),'Offline test fixture')
writeFileSync(join(root,'solution.txt'),'5')
writeFileSync(join(root,'evaluator/evaluator.py'),`def evaluate(path):
    from pathlib import Path
    v=int(Path(path).read_text().strip())
    return {'combined_score':max(0,v),'judge_result':'ACCEPTED' if v>=0 else 'RUNTIME_ERROR'}
`)

const ctx=new Context()
const mode=process.env.VCR_MODE??'full'
const has=(feature)=>mode!=='native' && mode!=='without-'+feature
const prompts=[]
const agent={id:'offline-'+mode,steer(){},inject(){},session:{id:'offline-'+mode,header:{cwd:root}}}
const call=(name,args={})=>ctx.tools.get(name).execute(args,{agent,callId:name,signal:new AbortController().signal})
const step=(n=1)=>call('evolve_run',{max_budget:3,candidates:n,max_population:3,k:2})
const code=(name)=>`return {name:'${name}',inject:['evolve'],apply(ctx) {
 ctx.effect(()=>ctx.evolve.register('select',{name:'${name}',async select(population){return (await population.rows()).at(0).id}}))
}}`
try {
 await ctx.plugin(SystemPrompt)
 await ctx.plugin(Tools)
 await ctx.plugin(Subprocess)
 await ctx.plugin({name:'offline-worker-fixture',apply(c){
  c.provide('subagents',{getProvider:n=>n==='candidate-builder'?{name:n}:undefined,
   async start(_n,opts){
    prompts.push(opts.prompt[0].text)
    const dir=opts.confine.root
    const file=join(dir,'solution.txt')
    writeFileSync(file,basename(dir)==='c000002'?'-1':'9')
    const report='VCR: '+JSON.stringify({decision:'rebut',scope:'redesign',reason:'Measured alternative',
      ideas:[{source:'c000000',idea:'keep initialization'},{source:'c000001',idea:'alternate update'}]})
    return {result:Promise.resolve({stopReason:'completed',output:[{type:'text',text:report}]}),dispose(){}}
   },
  })
 }})
 await ctx.plugin(DynamicRunner)
 await ctx.plugin(runtime)
 const stock=ctx.evolve.providerStacks()
 assert.equal((await step()).best_fitness,9)
 if(has('abi')) {
  await call('vcr_propose',{bottleneck:'current solution update',hypothesis:'A different update should improve',
   direction:'alternative update',expected:'positive score change',evidence:['c000001']})
 } else assert.equal(ctx.tools.get('vcr_propose'),undefined)
 if(has('ecl')) {
  await call('vcr_learn',{key:'update',claim:'current solution update observed',condition:'current solution',
   uncertainty:'observational',support:['c000001']})
 } else assert.equal(ctx.tools.get('vcr_learn'),undefined)
 const define=await call('evolve_define',{name:'strategy-a',purpose:'test definition',host_code:code('test-first')})
 assert((await call('evolve_activate',{plugin_id:define.plugin_id})).ok)
 assert.equal((await step()).remaining,1)
 const define2=await call('evolve_define',{plugin_id:define.plugin_id,name:'strategy-b',purpose:'test replacement',host_code:code('test-second')})
 assert((await call('evolve_activate',{plugin_id:define2.plugin_id,package_id:define2.package_id})).ok)
 assert.equal((await step()).remaining,0)
 await call('evolve_deactivate',{plugin_id:define.plugin_id,remove:true})
 assert.deepEqual(ctx.evolve.providerStacks(),stock)
 assert.equal((await call('evolve_status')).budget.used,3)
 const pop=readFileSync(join(root,'run/population.jsonl'),'utf8').trim().split('\n').map(JSON.parse)
 assert.equal(pop.find(x=>x.id==='c000002').fitness,0)
 const path=join(root,'run/vcr/events.jsonl')
 if(mode==='native'){
  assert(!existsSync(path))
 }else{
  const read=()=>readFileSync(path,'utf8').trim().split('\n').map(JSON.parse)
  const all=read()
  assert.equal(prompts[1].includes('Agent provisional hypothesis'),has('abi'))
  assert.equal(prompts[1].includes('Conditional prior observations'),has('ecl'))
  assert.equal(all.some(x=>x.type==='worker-output'&&x.decision==='rebut'),has('abi'))
  assert.equal(all.some(x=>x.type==='worker-output'&&x.ideas.length===2),has('ecl'))
  assert.equal(all.some(x=>x.type==='provider'&&x.name==='test-second'),has('rme'))
  if(has('abi')) assert(all.some(x=>x.type==='score'&&x.hypothesis&&x.judge==='RUNTIME_ERROR'))
  if(has('ecl')){
   const e=join(root,'run/evals/c000001.json')
   writeFileSync(e,JSON.stringify({fitness:7,metrics:{judge_result:'ACCEPTED',combined_score:7}}))
   assert.equal((await call('vcr_context',{query:'current solution'})).knowledge.length,0)
   assert(read().some(x=>x.type==='knowledge-invalidated'&&x.candidate==='c000001'))
  }
 }
 console.log(JSON.stringify({mode,workspace:root,candidates:3,modelCalls:0,nativeTools:true,verified:true}))
} finally { await ctx.fiber.dispose() }


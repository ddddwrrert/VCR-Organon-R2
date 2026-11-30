import { digest } from '../plugins/dsh-evolve-loop/src/vcr/shared.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync,mkdirSync,writeFileSync,readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { allocated,proposal,score,knowledge,context,workerPrompt } from '../plugins/dsh-evolve-loop/src/vcr.js'

test('official failures and infrastructure failures retain different evidence',()=>{
  const task=mkdtempSync(join(tmpdir(),'vcr-score-'))
  writeFileSync(join(task,'task.json'),'{"program":"solution.cpp"}')
  mkdirSync(join(task,'run','evals'),{recursive:true})
  for(const [i,metrics] of [[1,{error:0}],[2,{judge_result:'COMPILATION_ERROR'}]]){
    const cid='c'+String(i).padStart(6,'0')
    const d=join(task,'run','candidates',cid)
    mkdirSync(d,{recursive:true})
    writeFileSync(join(d,'solution.cpp'),'fixture-'+i)
    writeFileSync(join(task,'run','evals',cid+'.json'),JSON.stringify({fitness:0,metrics}))
    allocated(task,cid,'c000000')
    const receipt = { source: digest('fixture-'+i),
      evaluation: digest(JSON.stringify({ fitness: 0, metrics })) }
    assert.equal(score(task,cid,0).official,false)
    assert.equal(score(task,cid,0,undefined,receipt).official,i===2)
  }
  assert.throws(()=>knowledge(task,{key:'bad',claim:'unsupported',condition:'any',
    uncertainty:'test',support:['c000001']}),/No official evidence/)
  knowledge(task,{key:'failure',claim:'compile failure occurred',condition:'fixture',
    uncertainty:'single case',support:['c000002']})
  assert.equal(context(task,'compile').knowledge.length,1)
  const hypothesis=proposal(task,{bottleneck:'compile',hypothesis:'compile failure',
    direction:'inspect',expected:'works',evidence:['c000002'],reference:'c000002'})
  assert(Number.isInteger(hypothesis.seq))
  allocated(task,'c000003','c000000')
  assert.match(workerPrompt(task,'c000003','inspect compile fixture'),/second-reference snippet/)
  // Changing the candidate bytes makes the existing evidence stale.
  writeFileSync(join(task,'run','candidates','c000002','solution.cpp'),'modified')
  assert.equal(context(task,'compile').knowledge.length,0)
  const raw=readFileSync(join(task,'run','vcr','events.jsonl'),'utf8')
  assert.match(raw,/knowledge-invalidated/)
})


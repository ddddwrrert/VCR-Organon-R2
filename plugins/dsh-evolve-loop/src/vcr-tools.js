import { defineTool } from '@deepseek-ai/dsh-tools'
import { runPaths } from './candidates.js'
import { context, enabled, knowledge, proposal } from './vcr.js'

const str={type:'string'}
const ids={type:'array',items:str}
export function registerEvidenceTools(ctx) {
  const add=(name,description,parameters,operation)=>ctx.tools.register(defineTool({
    name,description,parameters,
    output:{schema:{type:'json'},render:(_args,value)=>[{type:'text',text:JSON.stringify(value)}]},
    execute:(args,{agent})=>operation(runPaths(agent).task,args),
  }))
  if(enabled('abi')) add('vcr_propose','Record the current bottleneck, a falsifiable hypothesis and an optional suggestion for the next Worker. Leave design choices to the Worker.',
    {bottleneck:{...str,required:true}, hypothesis:{...str,required:true},direction:{...str,required:true},
      expected:{...str,required:true},evidence:ids,parent:str,reference:str},proposal)
  if(enabled('ecl')) add('vcr_learn','Record or revise a conditional observation with official supporting and counterexample candidates. Use no causal attribution without a valid control.',
    {key:{...str,required:true},claim:{...str,required:true},condition:{...str,required:true},
      uncertainty:{...str,required:true},support:{...ids,required:true},counter:ids},knowledge)
  if(enabled('abi')||enabled('ecl')||enabled('rme')) add('vcr_context','Read bounded current evidence, hypothesis outcomes, conditional lessons and actual strategy exposure.',
    {query:str},(task,{query})=>context(task,query)??{available:false})
}

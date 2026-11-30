import { enabled, optional } from '../config.js'
import { records, event } from '../evidence/event-store.js'
import { excerpt } from '../shared.js'

const taskVersions = new Map()
function versionsFor(task) {
  if (!taskVersions.has(task)) taskVersions.set(task, new Map())
  return taskVersions.get(task)
}
export function meta(task,tool,args,value,seconds) {
  if(!enabled('rme')) return
  optional(()=>{
    const versions=versionsFor(task)
    const plugin=value?.plugin_id??args.plugin_id
    const version=value?.package_id ?? versions.get(plugin)
    if(tool==='evolve_activate'&&value?.ok) versions.set(plugin,version)
    if(tool==='evolve_deactivate'&&value?.ok) versions.delete(plugin)
    const history=records(task)
    event(task,'meta',{tool,plugin,version,status:!value?'failed':tool==='evolve_define'?'defined':value?.ok?(value.mode==='update'?'replaced':tool==='evolve_deactivate'?'revoked':'active'):'failed',
      reason:excerpt(args.purpose), expectation:excerpt(args.expectation), seconds,
      source:tool==='evolve_define'?args.host_code:undefined, providers:value?.providers,changed:value?.changed},history)
  })
}
const providerVersions = new WeakMap()
export function providerVersion(implementation, plugin, version) {
  providerVersions.set(implementation, { plugin, version })
}

export function provider(task,slot,implementation,settings={}) {
  if(!enabled('rme')) return
  return optional(()=>event(task,'provider',{slot,name:implementation.name??'custom', revision:providerVersions.get(implementation),
    activeVersions:Object.fromEntries(versionsFor(task)),...settings}).seq)
}
export function snapshot(task,candidateWallMs,providerEvent) { return enabled('rme')?{versions:Object.fromEntries(versionsFor(task)),wallMs:candidateWallMs,providerEvent}:undefined }



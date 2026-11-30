import { mkdirSync, readFileSync, existsSync, appendFileSync } from 'node:fs'
import { join } from 'node:path'
const book = task => join(task,'run','vcr','events.jsonl')
export function records(task) {
  const file=book(task)
  if (!existsSync(file)) return []
  return readFileSync(file,'utf8').split('\n').filter(Boolean).map(JSON.parse)
}
export function event(task, type, data, history=records(task)) {
  const row={seq:(history.at(-1)?.seq??0)+1, utc:new Date().toISOString(), type, ...data}
  mkdirSync(join(task,'run','vcr'),{recursive:true})
  appendFileSync(book(task),JSON.stringify(row)+'\n')
  return row
}
export function currentScores(history) {
  return new Map(history.filter(e=>e.type==='score').map(e=>[e.candidate,e]))
}

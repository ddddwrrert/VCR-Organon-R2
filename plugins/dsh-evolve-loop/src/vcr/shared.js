import { createHash } from 'node:crypto'
export const digest = bytes => createHash('sha256').update(bytes).digest('hex')
export const id = /^c\d{6}$/
export const words = text => new Set(String(text).toLowerCase().match(/[\p{L}\p{N}_-]{2,}/gu) ?? [])
export const excerpt = (s, n=500) => typeof s === 'string' ? s.slice(0,n) : ''

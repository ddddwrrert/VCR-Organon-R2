import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { Evolve } from '../plugins/dsh-evolve-loop/src/evolve.js'
import { enabled, mode, providerVersion } from '../plugins/dsh-evolve-loop/src/vcr.js'

const modes = ['native', 'full', 'without-abi', 'without-ecl', 'without-rme']
if (!process.env.VCR_TEST_CHILD) {
  for (const mode of modes) {
    test(mode, () => {
      execFileSync(process.execPath, ['--test', import.meta.filename], {
        env: { ...process.env, VCR_MODE: mode, VCR_TEST_CHILD: '1' },
        stdio: 'pipe',
      })
    })
  }
} else {
  test('native loop records the actual dynamic selection and evaluator receipt', async () => {
    const task = await mkdtemp(join(tmpdir(), 'vcr-runtime-'))
    try {
      await mkdir(join(task, 'evaluator'))
      await writeFile(join(task, 'task.json'), JSON.stringify({
        program: 'solution.txt', timeout: 5, max_retries: 0,
      }))
      await writeFile(join(task, 'solution.txt'), 'baseline')
      const evolve = new Evolve({
        subagents: { getProvider: () => ({}) },
        get: service => service === 'subprocess' ? {
          resolveExecutable: async () => 'fixture-python',
          spawn: () => ({
            done: Promise.resolve({ exitCode: 0 }),
            collected: { stdout: { readFrom: () => ({
              text: JSON.stringify({ fitness: 2, metrics: { judge_result: 'ACCEPTED' } }),
            }) } },
          }),
        } : undefined,
      })
      const selection = { name: 'fixture-select', select: async () => 'c000000' }
      const original = evolve.getProvider('select')
      const dispose = evolve.register('select', selection)
      providerVersion(selection, 'fixture-plugin', 'fixture-v1')
      evolve.register('mutate', async ({ parent }, runtime) => runtime.allocate(parent))
      const result = await evolve.run({ maxBudget: 1, maxPopulation: 2 }, {
        agent: { session: { header: { cwd: task } } },
      })
      assert.equal(result.remaining, 0)
      assert.equal(result.best_fitness, 2)
      dispose()
      assert.equal(evolve.getProvider('select'), original)
      const journal = join(task, 'run', 'vcr', 'events.jsonl')
      if (mode === 'native') {
        await assert.rejects(readFile(journal), { code: 'ENOENT' })
      } else {
        const rows = (await readFile(journal, 'utf8')).trim().split('\n').map(JSON.parse)
        const score = rows.find(row => row.type === 'score' && row.candidate === 'c000001')
        assert.equal(score.official, true)
        assert.equal(Boolean(score.exposure), enabled('rme'))
        assert.equal(rows.some(row => row.type === 'provider' &&
          row.slot === 'select' && row.revision?.version === 'fixture-v1'), enabled('rme'))
      }
    } finally {
      await rm(task, { recursive: true, force: true })
    }
  })
}

import { describe, expect, it } from 'vitest'
import { cases } from '.'
import { defaultHandlers, queryLibrary } from './library'
import { chooseFix, diagnose, newSession, query, score, takeHint } from '../../../../sim/cases'
import { runPsql } from '../../../../sim/psqlRouter'

describe('troubleshooting cases', () => {
  it('has 9 cases with unique ids', () => {
    expect(cases).toHaveLength(9)
    expect(new Set(cases.map((c) => c.id)).size).toBe(9)
  })

  for (const c of cases) {
    describe(c.id, () => {
      it('has 40 evidence points, one right diagnosis and one best fix', () => {
        expect(c.evidence.reduce((a, e) => a + e.points, 0)).toBe(40)
        expect(c.diagnosis.filter((d) => d.correct)).toHaveLength(1)
        expect(c.fixes.filter((f) => f.verdict === 'best')).toHaveLength(1)
        expect(c.fixes.find((f) => f.verdict === 'best')!.points).toBe(30)
      })

      it('lets every piece of evidence be found from the query library', () => {
        const all = [...(c.console.library ?? []), ...queryLibrary.flatMap((g) => g.items)]
        let s = newSession()
        for (const q of all) s = query(c, defaultHandlers, s, q.sql)
        for (const e of c.evidence) {
          const viaSetting = Object.entries(c.console.settingEvidence ?? {}).find(([, id]) => id === e.id)
          if (viaSetting) s = query(c, defaultHandlers, s, `SHOW ${viaSetting[0]};`)
          expect(s.found, e.id).toContain(e.id)
        }
      })

      it('answers every library query', () => {
        for (const q of [...(c.console.library ?? []), ...queryLibrary.flatMap((g) => g.items)]) {
          const out = runPsql(q.sql, c.console.settings, c.console.handlers, defaultHandlers)
          expect(out.kind === 'notice' && out.code === 'unknown', q.label).toBe(false)
        }
      })

      it('scores a perfect run 100 and a careless one lower', () => {
        let s = newSession()
        s = { ...s, found: c.evidence.map((e) => e.id) }
        const right = c.diagnosis.find((d) => d.correct)!.id
        const best = c.fixes.find((f) => f.verdict === 'best')!.id
        expect(score(c, chooseFix(diagnose(s, right), best)).total).toBe(100)
        const bad = c.fixes.find((f) => f.verdict === 'harmful')!.id
        const wrong = c.diagnosis.find((d) => !d.correct)!.id
        expect(score(c, chooseFix(diagnose(takeHint(c, newSession()), wrong), bad)).total).toBe(0)
      })
    })
  }

  it('refuses writes in the console', () => {
    const c = cases[0]
    expect(runPsql('SELECT pg_terminate_backend(123);', c.console.settings, c.console.handlers, defaultHandlers)).toMatchObject({ kind: 'notice', code: 'readOnly' })
    expect(runPsql('vacuum full orders', c.console.settings, c.console.handlers, defaultHandlers)).toMatchObject({ kind: 'notice', code: 'readOnly' })
    expect(runPsql('show nonsense', c.console.settings, c.console.handlers, defaultHandlers)).toMatchObject({ kind: 'error' })
  })
})

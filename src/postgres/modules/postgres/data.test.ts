import { describe, expect, it } from 'vitest'
import { scenarios } from './data/scenarios'
import { componentById } from './data/components'
import { pages8k } from './data/page'
import { quizzes } from './data/quizzes'
import { glossary } from './data/glossary'
import { learningPath } from './data/learningPath'
import { postgresModule } from '.'

/** Cross-checks every id in the PostgreSQL data: walkthroughs, components, pages, quizzes, glossary, learning path. */
function dataErrors(): string[] {
  const errs: string[] = []
  const ids = new Set<string>()
  const hud = postgresModule.hud as Exclude<typeof postgresModule.hud, 'oracle'>
  for (const sc of scenarios) {
    if (ids.has(sc.id)) errs.push('dup scenario ' + sc.id)
    ids.add(sc.id)
    const stepIds = new Set<string>()
    for (const st of sc.steps) {
      if (stepIds.has(st.id)) errs.push(`${sc.id}: dup step ${st.id}`)
      stepIds.add(st.id)
      for (const c of [...st.highlight, ...st.packetPath, ...(st.effects?.hide ?? []), ...(st.effects?.show ?? []), ...(st.effects?.alert ?? []), ...(st.effects?.clearAlert ?? [])])
        if (!componentById[c]) errs.push(`${sc.id}/${st.id}: unknown component ${c}`)
      if (!st.cameraTarget?.position) errs.push(`${sc.id}/${st.id}: no camera`)
      const z = st.effects?.zoom
      if (z) {
        const pid = z.pageId ?? z.fileId
        if (!pages8k[pid]) errs.push(`${sc.id}/${st.id}: unknown page ${pid}`)
        else if (z.lp && !pages8k[pid].linePointers.some((l: any) => l.lp === z.lp)) errs.push(`${sc.id}/${st.id}: lp ${z.lp} not on ${pid}`)
      }
      for (const k of Object.keys(st.effects?.counters ?? {})) if (!hud.counters.some((c: any) => c.key === k)) errs.push(`${sc.id}/${st.id}: counter ${k} not in HUD`)
      if (st.packetPath.length === 0) errs.push(`${sc.id}/${st.id}: empty packetPath`)
    }
    for (const k of Object.keys(sc.initialState?.counters ?? {})) if (!hud.counters.some((c: any) => c.key === k)) errs.push(`${sc.id}: init counter ${k} not in HUD`)
    for (const pid of Object.values(sc.initialState?.pages ?? {})) if (!pages8k[pid as string]) errs.push(`${sc.id}: init page ${pid}`)
    const q = quizzes[sc.id]
    if (!q || q.length !== 5) errs.push(`${sc.id}: quiz count ${q?.length}`)
    for (const qq of q ?? []) if (qq.hint && !componentById[qq.hint]) errs.push(`${qq.id}: hint ${qq.hint}`)
    for (const opt of postgresModule.optionsUsedBy(sc)) if (!postgresModule.options.some((o: any) => o.key === opt)) errs.push(`${sc.id}: option ${opt} not declared`)
    // every option combination must leave at least 3 steps
    const used = postgresModule.optionsUsedBy(sc)
    for (let mask = 0; mask < 1 << used.length; mask++) {
      const opts = Object.fromEntries(used.map((k: string, i: number) => [k, !!(mask & (1 << i))]))
      const n = postgresModule.resolveSteps(sc, opts).length
      if (n < 3) errs.push(`${sc.id}: only ${n} steps for ${JSON.stringify(opts)}`)
    }
  }
  for (const g of glossary) if (g.componentId && !componentById[g.componentId]) errs.push('glossary ' + g.term + ' → ' + g.componentId)
  const terms = glossary.map((g: any) => g.term.toLowerCase())
  if (new Set(terms).size !== terms.length) errs.push('duplicate glossary term')
  for (const l of learningPath) for (const id of l.scenarioIds) if (!ids.has(id)) errs.push('learning path ' + id)
  const inPath = new Set(learningPath.flatMap((l: any) => l.scenarioIds))
  for (const id of ids) if (!inPath.has(id)) errs.push('not in learning path: ' + id)
  // page invariants
  for (const [k, pg] of Object.entries(pages8k) as any) {
    const normal = pg.linePointers.filter((l: any) => l.lp_flags === 'LP_NORMAL').map((l: any) => l.lp).sort()
    const tup = pg.tuples.map((t: any) => t.lp).sort()
    if (JSON.stringify(normal) !== JSON.stringify(tup)) errs.push(`page ${k}: tuples ${tup} vs normal lps ${normal}`)
    if (pg.header.pd_lower !== 24 + 4 * pg.linePointers.length) errs.push(`page ${k}: pd_lower ${pg.header.pd_lower} != ${24 + 4 * pg.linePointers.length}`)
    const minOff = Math.min(...pg.linePointers.filter((l: any) => l.lp_flags === 'LP_NORMAL').map((l: any) => l.lp_off))
    if (pg.header.pd_upper !== minOff) errs.push(`page ${k}: pd_upper ${pg.header.pd_upper} != ${minOff}`)
  }
  return errs
}

describe('PostgreSQL data', () => {
  it('has no broken references and consistent 8 KB pages', () => {
    expect(dataErrors()).toEqual([])
  })
  it('has eleven walkthroughs with five quiz questions each', () => {
    expect(scenarios).toHaveLength(11)
    for (const sc of scenarios) expect(quizzes[sc.id]).toHaveLength(5)
  })
})

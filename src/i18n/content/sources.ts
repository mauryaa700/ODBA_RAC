import { scenarios } from '../../data/scenarios'
import { componentById } from '../../data/components'
import { cases } from '../../data/cases'
import { quizzes } from '../../data/quizzes'
import { glossary } from '../../data/glossary'
import { learningPath } from '../../data/learningPath'
import type { ContentNamespace } from '../languages'

/**
 * The data objects whose prose lives in per-locale content files. Each namespace is an
 * object keyed by stable ids so keys survive reordering (scenarios.<scenarioId>.steps.<stepId>.title).
 */
export function contentSources(): Record<Exclude<ContentNamespace, 'phrases'>, unknown> {
  return {
    scenarios: Object.fromEntries(scenarios.map((s) => [s.id, s])),
    components: componentById,
    cases: Object.fromEntries(cases.map((c) => [c.id, c])),
    quizzes,
    glossary: Object.fromEntries(glossary.map((g) => [g.term.replace(/\s+/g, '_'), g])),
    learningPath: Object.fromEntries(learningPath.map((l) => [l.id, l])),
  }
}

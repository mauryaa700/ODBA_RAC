import { describe, expect, it } from 'vitest'
import { labQuizzes } from './labQuizzes'
import { labs } from './labs'
import { learningPath } from './learningPath'
import { caseById } from './cases'

describe('lab quizzes and learning path links', () => {
  it('every lab has five well-formed questions', () => {
    for (const lab of labs) {
      const qs = labQuizzes[lab.id]
      expect(qs, lab.id).toHaveLength(5)
      for (const q of qs) {
        expect(q.answer).toBeGreaterThanOrEqual(0)
        expect(q.answer).toBeLessThan(q.options.length)
        expect(new Set(q.options).size).toBe(q.options.length)
      }
    }
  })
  it('every case id on the learning path exists', () => {
    for (const l of learningPath) for (const id of l.caseIds ?? []) expect(caseById[id], id).toBeTruthy()
  })
})

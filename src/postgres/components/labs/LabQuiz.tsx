import { useState } from 'react'
import { LAB_QUIZ_PASS, labQuizText, labQuizzes } from '../../modules/postgres/data/labQuizzes'
import { Panel } from './LabShell'

const KEY = 'pg-lab-quiz-v1'

export function readLabQuizBest(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}')
  } catch {
    return {}
  }
}

function saveLabQuizBest(id: string, score: number) {
  const all = readLabQuizBest()
  if ((all[id] ?? -1) < score) {
    all[id] = score
    try {
      localStorage.setItem(KEY, JSON.stringify(all))
    } catch {
      /* storage unavailable */
    }
  }
}

export const labDone = (id: string) => (readLabQuizBest()[id] ?? 0) >= LAB_QUIZ_PASS

/** Five questions at the end of a lab; passing marks the lab as done on the learning path. */
export function LabQuiz({ labId }: { labId: string }) {
  const qs = labQuizzes[labId] ?? []
  const [i, setI] = useState(0)
  const [picked, setPicked] = useState<number | null>(null)
  const [score, setScore] = useState(0)
  const [done, setDone] = useState(false)
  const [best, setBest] = useState(() => readLabQuizBest()[labId])
  if (!qs.length) return null
  const q = qs[i]

  if (done)
    return (
      <Panel title={labQuizText.title}>
        <p className="text-lg font-semibold text-white" aria-live="polite">
          {labQuizText.result(score, qs.length)}
        </p>
        <p className={`mt-1 text-sm ${score >= LAB_QUIZ_PASS ? 'text-emerald-200' : 'text-slate-300'}`}>{score >= LAB_QUIZ_PASS ? labQuizText.passed : labQuizText.failed}</p>
        <button
          type="button"
          onClick={() => {
            setI(0)
            setPicked(null)
            setScore(0)
            setDone(false)
          }}
          className="mt-3 rounded-md border border-sky-400/50 px-3 py-1.5 text-xs text-sky-100 hover:bg-sky-400/15"
        >
          {labQuizText.again}
        </button>
      </Panel>
    )

  return (
    <Panel title={labQuizText.title} note={`${labQuizText.note(LAB_QUIZ_PASS, qs.length)}${best !== undefined ? ` ${labQuizText.best(best, qs.length)}` : ''}`}>
      <fieldset>
        <legend className="text-xs text-slate-400">{labQuizText.question(i + 1, qs.length)}</legend>
        <p className="mt-1 text-[15px] text-white">{q.q}</p>
        <div className="mt-2 space-y-1.5">
          {q.options.map((o, k) => {
            const reveal = picked !== null && (k === q.answer || k === picked)
            return (
              <button
                key={k}
                type="button"
                disabled={picked !== null}
                onClick={() => {
                  setPicked(k)
                  if (k === q.answer) setScore((s) => s + 1)
                }}
                aria-pressed={picked === k}
                className={`block w-full rounded-md border px-3 py-2 text-left text-sm ${
                  reveal ? (k === q.answer ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-50' : 'border-rose-400/60 bg-rose-500/15 text-rose-50') : 'border-white/10 bg-black/20 text-slate-100 hover:border-sky-400/50'
                }`}
              >
                {o}
              </button>
            )
          })}
        </div>
      </fieldset>
      {picked !== null && (
        <div className="mt-3" aria-live="polite">
          <p className="text-sm text-slate-200">
            <b>{picked === q.answer ? labQuizText.right : labQuizText.wrong}</b> {q.why}
          </p>
          <button
            type="button"
            onClick={() => {
              if (i + 1 < qs.length) {
                setI(i + 1)
                setPicked(null)
              } else {
                saveLabQuizBest(labId, score)
                setBest(readLabQuizBest()[labId])
                setDone(true)
              }
            }}
            className="mt-2 rounded-md border border-sky-400/50 px-3 py-1.5 text-xs text-sky-100 hover:bg-sky-400/15"
          >
            {i + 1 < qs.length ? labQuizText.next : labQuizText.finish}
          </button>
        </div>
      )}
    </Panel>
  )
}

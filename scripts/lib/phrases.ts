/**
 * Collects runtime-generated English text (simulator event logs and results, inspector popups,
 * MAA verdicts, plan explanations) from the source files listed below. Template literals become
 * phrase templates: `Gap detected (sequences ${a}…${b})` → "Gap detected (sequences {{v0}}…{{v1}})".
 * At runtime tp() matches a generated string against these templates (src/i18n/index.ts).
 */
import ts from 'typescript'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export const PHRASE_FILES = [
  'src/simulation/dataGuardSimulator.ts',
  'src/simulation/racSimulator.ts',
  'src/simulation/maaOrchestrator.ts',
  'src/simulation/lockSimulator.ts',
  'src/simulation/undoSimulator.ts',
  'src/simulation/planSimulator.ts',
  'src/engine/caseEngine.ts',
  'src/data/cases.ts',
  'src/data/dgCases.ts',
  'src/data/racCases.ts',
]
const SINKS = new Set(['log', 'ok', 'fail', 'failWith'])
const PROPS = new Set(['title', 'subtitle', 'reason', 'detail', 'fix', 'tradeOff', 'headline', 'rto', 'rpo'])

const isText = (t: string) => /\p{Ll}{2,}/u.test(t.replace(/\{\{v\d+\}\}/g, '')) && /\s/.test(t.trim())

function templateOf(e: ts.Expression, sf: ts.SourceFile): string[] {
  if (ts.isParenthesizedExpression(e)) return templateOf(e.expression, sf)
  if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) return [e.text]
  if (ts.isConditionalExpression(e)) return [...templateOf(e.whenTrue, sf), ...templateOf(e.whenFalse, sf)]
  if (ts.isTemplateExpression(e)) {
    let s = e.head.text
    const inner: string[] = []
    e.templateSpans.forEach((sp, i) => {
      s += `{{v${i}}}` + sp.literal.text
      inner.push(...templateOf(sp.expression, sf).filter((x) => !/\{\{v\d+\}\}/.test(x) || true))
    })
    return [s, ...inner]
  }
  return []
}

export function collectPhrases(root: string): string[] {
  const out = new Set<string>()
  for (const rel of PHRASE_FILES) {
    const file = join(root, rel)
    const sf = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
    const isCaseData = rel.startsWith('src/data/')
    const inInspectables = (n: ts.Node) => {
      for (let p = n.parent; p; p = p.parent) if (ts.isPropertyAssignment(p) && p.name.getText(sf) === 'inspectables') return true
      return false
    }
    const add = (e: ts.Expression, n: ts.Node) => {
      if (isCaseData && !inInspectables(n)) return
      for (const t of templateOf(e, sf)) if (isText(t)) out.add(t)
    }
    const visit = (n: ts.Node) => {
      if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && SINKS.has(n.expression.text)) n.arguments.forEach((a) => add(a, n))
      // log.push(`…`) in the undo simulator
      if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === 'push' && n.expression.expression.getText(sf) === 'log') n.arguments.forEach((a) => add(a, n))
      if (ts.isPropertyAssignment(n) && PROPS.has(n.name.getText(sf).replace(/['"]/g, ''))) add(n.initializer, n)
      // [label, value] rows of inspector popups
      if (ts.isArrayLiteralExpression(n) && n.elements.length === 2 && ts.isArrayLiteralExpression(n.parent) && ts.isPropertyAssignment(n.parent.parent) && n.parent.parent.name.getText(sf) === 'rows')
        n.elements.forEach((el) => add(el as ts.Expression, n))
      if (ts.isPropertyAssignment(n) && n.name.getText(sf) === 'lines' && ts.isArrayLiteralExpression(n.initializer))
        n.initializer.elements.forEach((el) => add(el as ts.Expression, n))
      ts.forEachChild(n, visit)
    }
    visit(sf)
  }
  return [...out].sort()
}

/**
 * Finds user-facing strings in .tsx files that are not translated:
 * JSX text, string literals rendered as JSX children, and literals in text attributes.
 * Ignores <code>/<pre>/<kbd>/<samp>, technical ALL-CAPS tokens and lines marked `// i18n-ignore`.
 */
import ts from 'typescript'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const ATTRS = new Set(['title', 'aria-label', 'placeholder', 'alt', 'label', 'aria-description', 'caption'])
const CODE_TAGS = new Set(['code', 'pre', 'kbd', 'samp'])

export interface Finding { file: string; line: number; text: string }

function walkDir(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f)
    if (statSync(p).isDirectory()) walkDir(p, out)
    else if (p.endsWith('.tsx') && !p.includes('.test.')) out.push(p)
  }
  return out
}

const isText = (s: string) => {
  const t = s.replace(/&[a-z]+;/g, ' ').trim() // HTML entities such as &gt; are not words
  if (!/\p{L}{2,}/u.test(t)) return false
  if (!/\p{Ll}/u.test(t)) return false // ALL CAPS technical tokens (SGA, V$SESSION)
  const letters = t.replace(/[^A-Za-z]/g, '')
  if (letters.length > 3 && letters.replace(/[^A-Z]/g, '').length / letters.length > 0.6) return false
  return true
}

export function findHardcoded(root: string): Finding[] {
  const out: Finding[] = []
  for (const file of walkDir(join(root, 'src'))) {
    const src = readFileSync(file, 'utf8')
    const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
    const lines = src.split('\n')
    const ignored = (n: ts.Node) => {
      const l = sf.getLineAndCharacterOfPosition(n.getStart(sf)).line
      return /i18n-ignore/.test(lines[l] ?? '') || /i18n-ignore/.test(lines[l - 1] ?? '')
    }
    const report = (n: ts.Node, text: string) => {
      if (ignored(n)) return
      out.push({ file: relative(root, file), line: sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1, text: text.trim().replace(/\s+/g, ' ').slice(0, 80) })
    }
    const inCode = (n: ts.Node) => {
      for (let p = n.parent; p; p = p.parent) if (ts.isJsxElement(p) && CODE_TAGS.has(p.openingElement.tagName.getText(sf))) return true
      return false
    }
    const leaves = (e: ts.Expression, n: ts.Node) => {
      if (ts.isParenthesizedExpression(e)) return leaves(e.expression, n)
      if (ts.isConditionalExpression(e)) { leaves(e.whenTrue, n); leaves(e.whenFalse, n); return }
      if (ts.isBinaryExpression(e) && [ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(e.operatorToken.kind)) { leaves(e.right, n); if (e.operatorToken.kind !== ts.SyntaxKind.AmpersandAmpersandToken) leaves(e.left, n); return }
      if ((ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) && isText(e.text) && /\s|^[A-Z]/.test(e.text.trim())) report(e, e.text)
      if (ts.isTemplateExpression(e)) { const s = e.head.text + e.templateSpans.map((x) => ' ' + x.literal.text).join(''); if (isText(s) && /\s/.test(s.trim())) report(e, s) }
    }
    const visit = (n: ts.Node) => {
      if (ts.isJsxText(n) && isText(n.text) && !inCode(n)) report(n, n.text)
      if (ts.isJsxExpression(n) && n.expression && n.parent && (ts.isJsxElement(n.parent) || ts.isJsxFragment(n.parent)) && !inCode(n)) leaves(n.expression, n)
      if (ts.isJsxAttribute(n) && ATTRS.has(n.name.getText(sf)) && n.initializer) {
        if (ts.isStringLiteral(n.initializer) && isText(n.initializer.text)) report(n, n.initializer.text)
        else if (ts.isJsxExpression(n.initializer) && n.initializer.expression) leaves(n.initializer.expression, n)
      }
      ts.forEachChild(n, visit)
    }
    visit(sf)
  }
  return out
}

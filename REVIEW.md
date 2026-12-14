# Review notes: languages, voice-over and themes

## ⚠️ Hindi translation: needs expert review

All Hindi text (`src/locales/hi/ui.json`, `src/content/hi/*.json`) was machine-assisted and
**needs review by a Hindi-speaking Oracle DBA** before it is presented as authoritative teaching
material. Priorities for the reviewer:

1. `src/content/hi/scenarios.json`: step explanations (the core teaching text) and the spoken
   `narration` lines of the SELECT scenario.
2. `src/content/hi/cases.json`: Troubleshoot symptoms, clues, options and final explanations.
3. `src/content/hi/quizzes.json`, `glossary.json`.
4. `src/content/hi/phrases.json`: runtime messages from the simulators (logs, inspector
   popups, verdicts). These are templates: keep every `{{v0}}`-style slot exactly.
5. `src/locales/hi/ui.json`: buttons, labels, tooltips, toasts.

Style rules applied (please keep them when editing):

- Oracle terms stay in English inside Hindi sentences: SGA, PGA, LGWR, DBWn, SCN, redo, undo,
  COMMIT, SQL, buffer cache, data file, ORA- codes, V$ view names, commands, parameters and code.
  Example: “COMMIT होने पर LGWR redo log buffer को online redo log file में लिखता है।”
- Conversational Hindi (हिन्दुस्तानी), not heavily Sanskritised technical Hindi.
- `{{name}}` placeholders and ORA- codes are checked automatically by `npm run i18n:check`
  (placeholder mismatches and changed Oracle terms are reported as errors for `hi`).

## Intentionally left in English

- SQL, commands, parameters, code samples, V$ view output and query results.
- Tool output shown verbatim in consoles: DGMGRL, crsctl, srvctl, ocrcheck, alert log lines, and
  the text of Oracle error messages after the code (`ORA-01555: snapshot too old`), because a DBA
  will see exactly this text on a real system.
- Proper names of products/features (Data Guard, Fast-Start Failover, Flashback, RMAN, ASM …).

## Tamil, Telugu, Marathi, Bengali

Structure only: the files exist (`src/locales/{ta,te,mr,bn}/ui.json`, `src/content/{lang}/`),
language switcher entries, fonts and pronunciation dictionaries are wired, and every missing key
falls back to English. `npm run i18n:check` reports their coverage but only enforces `en` and `hi`.
To add a translation, copy keys from the English file and translate values; nothing else changes.

## Voice-over

- Uses the browser's Web Speech API. Voice quality and availability of a Hindi (`hi-IN`) voice
  depend on the OS/browser (Chrome on Windows/Android and Edge usually have one; Firefox on Linux
  often has none). With no voice for the language the app shows a notice and keeps captions
  only; it never silently switches to an English voice.
- Pre-recorded audio, if present at `public/audio/{lang}/{scenarioId}/{stepId}.mp3`, is preferred
  over speech synthesis. None is shipped yet.
- Only the SELECT scenario has hand-written spoken `narration` lines. Other steps are narrated as
  “title. explanation” (same text as the side panel). Adding a `narration` field to any step
  (then `npm run i18n:extract` and translating the new keys) upgrades it.
- Pronunciation dictionaries: `src/narration/pronunciation/{lang}.ts` (reviewer: please check the
  Hindi letter spellings sound right with real voices).

## Themes / accessibility

- Text and status colour tokens are unit-tested for WCAG AA (4.5:1) in both themes
  (`src/theme/tokens.test.ts`). The 3D labels use a solid label background in light mode.
- Reduced motion follows `prefers-reduced-motion` and can be forced on with the "Reduced motion" toggle next to the theme switcher.

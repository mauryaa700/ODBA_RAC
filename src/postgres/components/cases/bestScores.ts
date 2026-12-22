const KEY = 'pg-cases-best-v1'

export function readBest(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}')
  } catch {
    return {}
  }
}

export function saveBest(id: string, score: number) {
  const all = readBest()
  if ((all[id] ?? -1) < score) {
    all[id] = score
    try {
      localStorage.setItem(KEY, JSON.stringify(all))
    } catch {
      /* storage may be unavailable */
    }
  }
}

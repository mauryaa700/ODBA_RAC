import { postgresModule } from './postgres'
import type { ModuleId, ModulePack, ModuleView } from './types'

/**
 * The PostgreSQL section has one module pack. The shell reads it through getModule()
 * so the components stay data-driven (all texts live in ./postgres/data).
 */
export const modules: Partial<Record<ModuleId, ModulePack>> = { postgres: postgresModule }

export function getModule(): ModulePack {
  return postgresModule
}

/**
 * Router path → page. "/postgres" is the section's home, "/postgres/labs/mvcc" is page "labs", sub "mvcc".
 */
export function routeFromPath(path: string): { view: ModuleView | 'home'; sub: string | null } {
  const prefix = postgresModule.hashPrefix ?? '/postgres'
  if (!path.startsWith(prefix)) return { view: 'home', sub: null }
  const [pagePart = '', sub = null] = path.slice(prefix.length + 1).split('/') as [string?, string?]
  const page = pagePart as ModuleView
  const known = postgresModule.pages.includes(page)
  return { view: known ? page : 'home', sub: known ? sub : null }
}

export function pathFor(view: ModuleView | 'home', sub: string | null = null): string {
  const prefix = postgresModule.hashPrefix ?? '/postgres'
  if (view === 'home') return prefix
  return sub ? `${prefix}/${view}/${sub}` : `${prefix}/${view}`
}

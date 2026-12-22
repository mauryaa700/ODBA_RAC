import type { Scenario, ScenarioStep, SimulationOptions } from '../../../../types'
import { connectScenario } from './01-connect'
import { startupScenario } from './02-startup'
import { selectScenario } from './03-select'
import { insertScenario } from './04-insert'
import { updateScenario } from './05-update'
import { deleteScenario } from './06-delete'
import { commitScenario } from './07-commit'
import { checkpointScenario } from './08-checkpoint'
import { recoveryScenario } from './09-recovery'
import { replicationScenario } from './10-replication'
import { vacuumScenario } from './11-vacuum'

/** The eleven PostgreSQL walkthroughs, in learning-path order. */
export const scenarios: Scenario[] = [
  connectScenario,
  startupScenario,
  selectScenario,
  insertScenario,
  updateScenario,
  deleteScenario,
  commitScenario,
  checkpointScenario,
  recoveryScenario,
  replicationScenario,
  vacuumScenario,
]

export const scenarioById: Record<string, Scenario> = Object.fromEntries(scenarios.map((s) => [s.id, s]))

/**
 * Step conditions are option keys: 'bufferHit', '!bufferHit', or several
 * joined with '&' ('!bufferHit&osCacheHit'). All parts must hold.
 */
function conditionParts(condition: string): { key: string; want: boolean }[] {
  return condition
    .split('&')
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => (p.startsWith('!') ? { key: p.slice(1), want: false } : { key: p, want: true }))
}

export function resolveSteps(scenario: Scenario, options: SimulationOptions): ScenarioStep[] {
  return scenario.steps.filter((step) => !step.condition || conditionParts(step.condition).every(({ key, want }) => !!options[key] === want))
}

export function optionsUsedBy(scenario: Scenario): string[] {
  const used = new Set<string>()
  for (const step of scenario.steps) if (step.condition) conditionParts(step.condition).forEach(({ key }) => used.add(key))
  return [...used]
}

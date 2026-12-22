import { useExplorerStore } from '../store/useExplorerStore'
import { getModule } from './active'

/** The active module pack, re-rendering the caller when the module changes. */
export function useModule() {
  useExplorerStore((s) => s.moduleId)
  return getModule()
}

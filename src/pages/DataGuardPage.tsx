import { useEffect } from 'react'
import { useExplorerStore } from '../store/useExplorerStore'
import { ScenarioWorkspace } from './LearnPage'
import { TroubleshootLibrary } from './TroubleshootLibrary'

const MAA_SCENARIO = 'maa-which'

/**
 * Data Guard tab. Sub-tabs: Learn (/dataguard, scenarios DG1–DG8), Sandbox (/dataguard/sandbox),
 * MAA (/dataguard/maa: RAC + Data Guard + Flashback / RMAN, "Which technology saves you?")
 * and Cases (/dataguard/cases). The scene, HUD and side panel are the shared workspace; the
 * scene switches to the two-site Data Guard view because the scenarios' module is 'dataguard'.
 */
export function DataGuardPage({ sub }: { sub: 'learn' | 'sandbox' | 'maa' }) {
  useEffect(() => {
    const st = useExplorerStore.getState()
    st.enterMode('dataguard', { scenarioId: sub === 'sandbox' ? 'dg-sandbox' : sub === 'maa' ? MAA_SCENARIO : st.dgScenarioId })
  }, [sub])
  return <ScenarioWorkspace mode="dataguard" />
}

/** Data Guard cases (they are also listed in the main Troubleshoot tab under the Data Guard filter). */
export function DataGuardCases() {
  return <TroubleshootLibrary only="dataguard" basePath="/dataguard/cases" embedded />
}

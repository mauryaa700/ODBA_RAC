import { dbByName, fmtSec, primaryOpen } from '../../simulation/dataGuardSimulator'
import { applyLagSecMaa, clock, currentRpoSec, maaUsers, MAA_SITES, protectionOf, SITE_LABEL, type MaaState } from '../../simulation/maaOrchestrator'
import { maaNodeLabel } from '../../data/maaVisual'
import { getActiveMaa, useExplorerStore } from '../../store/useExplorerStore'
import { clusterStatus } from './RacHud'
import { WhoSavedYouBadge } from './WhoSavedYouBadge'
import { tr } from '../../i18n'

/** Big message over the scene, above the caption (the "copied the mistake" moment, challenge prompts). */
export function MaaHeadline() {
  const h = useExplorerStore((s) => getActiveMaa(s)?.headline ?? null)
  if (!h) return null
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-28 z-40 flex justify-center px-3" role="status">
      <div
        className={`max-w-[40rem] rounded-lg border-2 px-4 py-2 text-center text-base font-extrabold shadow-2xl ${h.level === 'error' ? 'border-red-400 bg-red-950/90 text-red-100' : h.level === 'ok' ? 'border-emerald-400 bg-emerald-950/90 text-emerald-100' : 'border-amber-400 bg-amber-950/90 text-amber-100'}`}
      >
        {h.text}
      </div>
    </div>
  )
}

/** Live MAA panel over the scene: nodes, roles, protection, lag, RPO / RTO and the badges. */
export function MaaHud() {
  const maa = useExplorerStore((s) => getActiveMaa(s))
  if (!maa) return null
  return <MaaHudBody maa={maa} />
}

export function MaaHudBody({ maa }: { maa: MaaState }) {
  const users = maaUsers(maa)
  const working = users.filter((u) => u.state !== 'lost').length
  const inc = maa.incident
  const down = inc && !inc.resolved && working < users.length ? maa.t - inc.at : null
  const rpo = currentRpoSec(maa)
  const prot = protectionOf(maa)
  return (
    <div
      className="pointer-events-none absolute left-3 top-3 z-40 max-w-[calc(100%-1.5rem)] rounded-lg border border-white/10 bg-surface/85 px-3 py-2 font-mono text-[10.5px] text-slate-300 backdrop-blur md:max-w-[36rem]"
      aria-label={tr('maaHud.maaStatus')}
    >
      <div className="mb-1 flex flex-wrap items-baseline gap-x-3">
        <span>
          <span className="text-slate-500">{tr('maaHud.clock')} </span>
          <b className="text-slate-100">{clock(maa.t)}</b>
        </span>
        <span>
          <span className="text-slate-500">{tr('maaHud.users')} </span>
          <b className={working === users.length ? 'text-emerald-300' : working === 0 ? 'text-red-300' : 'text-amber-300'}>{tr('maaHud.working', { working, length: users.length })}</b>
        </span>
      </div>
      <div className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5">
        {MAA_SITES.map((site) => {
          const db = dbByName(maa.dg, site)
          const role = !maa.storageUp[site] ? 'SITE DOWN' : db?.needsReinstate ? 'needs REINSTATE' : db?.role === 'PRIMARY' ? (primaryOpen(maa.dg) ? 'PRIMARY' : 'PRIMARY (down)') : 'STANDBY'
          const status = clusterStatus(maa.rac[site])
          return (
            <div key={site} className="contents">
              <span className="whitespace-nowrap text-slate-500">{SITE_LABEL[site]}</span>
              <span>
                <b className={role.startsWith('PRIMARY') && role === 'PRIMARY' ? 'text-sky-300' : role === 'STANDBY' ? 'text-emerald-300' : 'text-red-300'}>{role}</b>
                <span className="text-slate-400">{tr('maaHud.node1Node2', { v1: maaNodeLabel(maa, site, 1), v3: maaNodeLabel(maa, site, 2) })}</span>
                {maa.storageUp[site] && status.text.split(' ')[0] !== 'HEALTHY' && (
                  <span style={{ color: status.color }}> · {status.text}</span>
                )}
              </span>
            </div>
          )
        })}
        <span className="whitespace-nowrap text-slate-500">{tr('maaHud.protection')}</span>
        <span>
          {maa.dg.mode.replace('Max', 'Maximum ')} ({prot}) · FSFO {maa.dg.observer.fsfo ? <b className="text-violet-300">ON</b> : tr('maaHud.off')}
          {maa.dg.observer.countdown !== null && <b className="text-red-300">{tr('maaHud.failoverInS', { v1: Math.ceil(maa.dg.observer.countdown) })}</b>}
        </span>
        <span className="whitespace-nowrap text-slate-500">{tr('maaHud.applyLag')}</span>
        <span>
          {fmtSec(applyLagSecMaa(maa))}
          {maa.delayed.enabled && <span className="text-slate-400">{tr('maaHud.hyd2MinDelayminsByDesign', { delayMins: maa.delayed.delayMins })}</span>}
        </span>
        <span className="whitespace-nowrap text-slate-500">RPO</span>
        <span>
          {(maa.dg.lastFailover && maa.dg.lastFailover.to === maa.dg.dbs.find((d) => d.role === 'PRIMARY' && !d.needsReinstate)?.name) || maa.dg.disaster ? (
            <b className={rpo < 0.001 ? 'text-emerald-300' : 'text-amber-300'}>{rpo < 0.001 ? tr('maaHud.n0NoCommittedDataLost') : tr('maaHud.ofCommitsLost', { v0: fmtSec(rpo) })}</b>
          ) : (
            <span>
              {rpo < 0.001 ? '0' : fmtSec(rpo)} <span className="text-slate-500">{tr('maaHud.ifTheSiteWereLostNow')}</span>
            </span>
          )}
        </span>
        <span className="whitespace-nowrap text-slate-500">RTO</span>
        <span>
          {down !== null ? (
            <b className="text-red-300">{tr('maaHud.usersWaiting', { v1: fmtSec(down) })}</b>
          ) : maa.badges.length ? (
            maa.badges[maa.badges.length - 1].rto
          ) : (
            <span className="text-slate-500">—</span>
          )}
        </span>
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-1.5">
        <span className="text-slate-500">{tr('maaHud.whoSavedYou')}</span>
        <WhoSavedYouBadge badges={maa.badges} compact />
      </div>
      <div className="mt-1 text-[9.5px] text-slate-500">{tr('maaHud.timingsSimplifiedForTeaching')}</div>
    </div>
  )
}

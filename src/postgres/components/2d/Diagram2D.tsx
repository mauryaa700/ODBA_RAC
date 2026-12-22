import { useEffect, useMemo, useRef, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { packetState } from '../../animation/packetState'
import { anchorFor, stepUsesPair } from '../../animation/paths'
import { useModule } from '../../modules/useModule'
import type { Layout2D, ModulePack } from '../../modules/types'
import {
  getAvailability,
  getCurrentStep,
  getWorldState,
  isComponentVisible,
  useExplorerStore,
} from '../../store/useExplorerStore'
import type { GridConfig, OracleComponent, ScenarioStep, Vec3 } from '../../types'
import { layoutCylinders } from '../../utils/layoutCylinders'

/**
 * Lightweight 2D version of the same architecture, drawn as SVG from the same
 * data files (components.ts, scenarios.ts). Used on small screens and when
 * WebGL is not available. Every component is a focusable button.
 */

const S = 26 // pixels per world unit
/** BlockGrid draws 4 rows and highlights one cell in the bottom row. */
const GRID_ROWS = 4
const GRID_TARGET_COL = 6
/** Oblique projection: depth (z) shifts things right and down a little. */
function project([x, y, z]: Vec3): [number, number] {
  return [(x + z * 0.5) * S, (-y + z * 0.3) * S]
}

function projectedBox(center: Vec3, size: Vec3) {
  const xs: number[] = []
  const ys: number[] = []
  for (const dx of [-0.5, 0.5])
    for (const dy of [-0.5, 0.5])
      for (const dz of [-0.5, 0.5]) {
        const [px, py] = project([center[0] + dx * size[0], center[1] + dy * size[1], center[2] + dz * size[2]])
        xs.push(px)
        ys.push(py)
      }
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
}

type P2 = [number, number]

function curvePath([ax, ay]: P2, [bx, by]: P2): string {
  const mx = (ax + bx) / 2
  const my = (ay + by) / 2 - Math.min(60, Math.hypot(bx - ax, by - ay) * 0.18)
  return `M${ax.toFixed(1)},${ay.toFixed(1)} Q${mx.toFixed(1)},${my.toFixed(1)} ${bx.toFixed(1)},${by.toFixed(1)}`
}

/** Components with the module's 2D placements applied (unchanged when it has none). */
function apply2d(components: ModulePack['components'], layout?: Layout2D): OracleComponent[] {
  if (!layout) return components
  return components.map((c) => {
    const n = layout.nodes[c.id]
    return n ? { ...c, position: n.position, size: n.size ?? c.size } : c
  })
}

/** Where a packet or connection meets a component, in SVG pixels. */
function makeAnchor(byId: Record<string, OracleComponent>, layout?: Layout2D) {
  return (id: string, step?: ScenarioStep | null): P2 => {
    const c = byId[id]
    if (!layout?.nodes[id] || !c) return project(anchorFor(id, step))
    if (c.grid && step) {
      const key = c.grid.stateKey
      const aboutBlock = key === 'block' ? step.effects?.block : step.effects?.buffers?.[key]
      if (step.targetBlock || aboutBlock) {
        // Same cell BlockGrid highlights.
        const b = projectedBox(c.position, c.size)
        const cw = (b.w - 8) / c.grid.cols
        const ch = (b.h - 8) / GRID_ROWS
        return [b.x + 4 + (GRID_TARGET_COL + 0.5) * cw, b.y + 4 + (GRID_ROWS - 0.5) * ch]
      }
    }
    return project(c.position)
  }
}
type Anchor = ReturnType<typeof makeAnchor>

function viewBox(components: ModulePack['components'], layout?: Layout2D) {
  // Bounds of the whole diagram (instance box + storage plate + client layer).
  const boxes = components.map((c) => projectedBox(c.position, c.shape === 'sphere' ? [1, 1, 1] : c.size))
  const minX = Math.min(...boxes.map((b) => b.x)) - 20
  const minY = Math.min(...boxes.map((b) => b.y)) - 40 - (layout?.padTop ?? 0)
  const maxX = Math.max(...boxes.map((b) => b.x + b.w)) + 20
  const maxY = Math.max(...boxes.map((b) => b.y + b.h)) + 30 + (layout?.padBottom ?? 0)
  return { minX, minY, w: maxX - minX, h: maxY - minY }
}

export default function Diagram2D() {
  const { components: raw, connections, text, layout2d } = useModule()
  const components = useMemo(() => apply2d(raw, layout2d), [raw, layout2d])
  const anchor = useMemo(() => makeAnchor(Object.fromEntries(components.map((c) => [c.id, c])), layout2d), [components, layout2d])
  const VIEW = useMemo(() => viewBox(components, layout2d), [components, layout2d])
  const step = useExplorerStore((s) => getCurrentStep(s))
  const containers = components.filter((c) => c.isContainer)
  const nodes = components.filter((c) => !c.isContainer)

  return (
    <div className="relative h-full w-full overflow-hidden">
      <svg
        viewBox={`${VIEW.minX} ${VIEW.minY} ${VIEW.w} ${VIEW.h}`}
        className="h-full w-full"
        role="group"
        aria-label={text.diagramAria}
      >
        <defs>
          <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="3" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        {containers.map((c) => (
          <Node2D key={c.id} c={c} nudge={layout2d?.nodes[c.id]?.labelNudge} />
        ))}
        {connections.map((c) => (
          <Connection2D key={c.id} id={c.id} from={c.from} to={c.to} hiddenUntilUsed={!!c.hiddenUntilUsed} anchor={anchor} />
        ))}
        {nodes.map((c) => (
          <Node2D key={c.id} c={c} nudge={layout2d?.nodes[c.id]?.labelNudge} />
        ))}
        {step && <Packet2D key={step.id} anchor={anchor} />}
      </svg>
    </div>
  )
}

function useStatus(id: string) {
  const visible = useExplorerStore((s) => isComponentVisible(s, id))
  const availability = useExplorerStore((s) => getAvailability(s, id))
  const status = useExplorerStore((s) =>
    s.activeIds === null ? 'idle' : s.activeIds.includes(id) ? 'active' : s.selectedId === id ? 'idle' : 'dim',
  )
  const hovered = useExplorerStore((s) => s.hoveredId === id || s.hintId === id)
  const selected = useExplorerStore((s) => s.selectedId === id)
  const alert = useExplorerStore((s) => getWorldState(s).alert.includes(id))
  return { visible, availability, status, hovered, selected, alert }
}

function Node2D({ c, nudge }: { c: OracleComponent; nudge?: [number, number] }) {
  const { visible, availability, status, hovered, selected, alert } = useStatus(c.id)
  const block = useExplorerStore((s) => {
    const w = getWorldState(s)
    if (!c.grid || c.grid.stateKey === 'block') return w.block
    return w.buffers[c.grid.stateKey] ?? 'absent'
  })
  const isCurrentRedo = useExplorerStore((s) => c.redoGroup !== undefined && getWorldState(s).currentRedoGroup === c.redoGroup)
  if (!visible) return null

  const opacity = availability === 'absent' ? 0 : hovered ? 1 : status === 'dim' ? 0.28 : availability === 'closed' && status !== 'active' ? 0.35 : 1
  const stroke = alert ? '#ff2d3d' : hovered || selected ? '#ffffff' : c.color
  const strokeWidth = hovered || selected || status === 'active' || alert ? 2.5 : 1.2
  const [cx, cy] = project(c.position)
  const label = (c.shortName ?? c.name) + (isCurrentRedo ? ' · CURRENT' : '')
  const select = () => useExplorerStore.getState().select(c.id)
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      select()
    }
  }

  let shape: ReactNode
  let labelPos: [number, number] = [cx, cy - 18]
  let anchor: 'middle' | 'start' = 'middle'

  switch (c.shape) {
    case 'glass':
    case 'platform': {
      const b = projectedBox(c.position, c.size)
      shape = (
        <rect
          x={b.x}
          y={b.y}
          width={b.w}
          height={b.h}
          rx={8}
          fill={c.color}
          fillOpacity={c.shape === 'glass' ? (alert ? 0.18 : 0.04) : 0.1}
          stroke={stroke}
          strokeOpacity={0.7}
          strokeDasharray={c.shape === 'glass' ? '6 4' : undefined}
          strokeWidth={strokeWidth}
          className={alert ? 'oae-flash' : undefined}
        />
      )
      labelPos = [b.x + 8, b.y + 14]
      anchor = 'start'
      break
    }
    case 'box':
    case 'grid': {
      const b = projectedBox(c.position, c.size)
      shape = (
        <>
          <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={5} fill={c.color} fillOpacity={0.35} stroke={stroke} strokeWidth={strokeWidth} />
          {c.shape === 'grid' && c.grid && <BlockGrid x={b.x} y={b.y} w={b.w} h={b.h} block={block} grid={c.grid} />}
        </>
      )
      labelPos = [b.x + b.w / 2, b.y - 5]
      break
    }
    case 'ring': {
      const r = c.size[0] * S
      shape = <circle cx={cx} cy={cy} r={r} fill="none" stroke={c.color} strokeWidth={c.size[1] * S} strokeOpacity={0.8} />
      labelPos = [cx - r - 6, cy + 4]
      anchor = 'start'
      return (
        <g {...a11y(c, select, onKey)} opacity={opacity} style={{ transition: 'opacity 400ms' }}>
          {shape}
          <circle cx={cx} cy={cy} r={r} fill="none" stroke={stroke} strokeWidth={strokeWidth} strokeOpacity={0.6} />
          <text x={cx} y={cy + r + 13} textAnchor="middle" className="fill-slate-100 text-[10px]">
            {label}
          </text>
        </g>
      )
    }
    case 'sphere': {
      const r = c.size[0] * S
      shape = <circle cx={cx} cy={cy} r={r} fill={c.color} stroke={stroke} strokeWidth={strokeWidth} filter={status === 'active' ? 'url(#glow)' : undefined} />
      labelPos = [cx, cy - r - 5]
      break
    }
    case 'capsule': {
      const [r, len] = c.size
      shape = (
        <rect
          x={cx - r * S}
          y={cy - (len / 2 + r) * S}
          width={2 * r * S}
          height={(len + 2 * r) * S}
          rx={r * S}
          fill={c.color}
          stroke={stroke}
          strokeWidth={strokeWidth}
          filter={status === 'active' ? 'url(#glow)' : undefined}
        />
      )
      labelPos = [cx, cy - (len / 2 + r) * S - 5]
      break
    }
    case 'laptop':
    case 'tower': {
      const [w, h] = c.size
      shape = (
        <>
          <rect x={cx - (w / 2) * S} y={cy - (h / 2) * S} width={w * S} height={h * S} rx={4} fill={c.color} fillOpacity={0.85} stroke={stroke} strokeWidth={strokeWidth} />
          {c.shape === 'laptop' && <rect x={cx - (w / 2) * S + 4} y={cy - (h / 2) * S + 4} width={w * S - 8} height={h * S - 12} fill="#1b1036" />}
        </>
      )
      labelPos = [cx, cy - (h / 2) * S - 5]
      break
    }
    case 'cylinder':
    case 'cylinders': {
      const [radius, height] = c.size
      const count = c.shape === 'cylinders' ? c.size[2] : 1
      const offsets = layoutCylinders(count, radius)
      const rx = radius * S
      const hh = height * S * 0.55
      shape = (
        <>
          {offsets.map((o, i) => {
            const [ox, oy] = project([c.position[0] + o[0], c.position[1], c.position[2] + o[2]])
            return (
              <g key={i}>
                <rect x={ox - rx} y={oy - hh / 2} width={rx * 2} height={hh} fill={c.color} stroke={stroke} strokeWidth={strokeWidth * 0.8} />
                <ellipse cx={ox} cy={oy + hh / 2} rx={rx} ry={rx * 0.35} fill={c.color} stroke={stroke} strokeWidth={strokeWidth * 0.8} />
                <ellipse cx={ox} cy={oy - hh / 2} rx={rx} ry={rx * 0.35} fill="#c9ffe1" stroke={stroke} strokeWidth={strokeWidth * 0.8} />
              </g>
            )
          })}
        </>
      )
      const [, topY] = project([c.position[0], c.position[1], c.position[2] + Math.min(...offsets.map((o) => o[2]))])
      labelPos = [cx, topY - hh / 2 - rx * 0.35 - 5]
      break
    }
  }

  return (
    <g {...a11y(c, select, onKey)} opacity={opacity} style={{ transition: 'opacity 400ms' }} className={status === 'active' ? 'oae-pulse' : undefined}>
      {shape}
      <text
        x={labelPos[0] + (nudge?.[0] ?? 0)}
        y={labelPos[1] + (nudge?.[1] ?? 0)}
        textAnchor={anchor}
        className={c.isContainer ? 'fill-slate-200 text-[11px] font-semibold uppercase tracking-wider' : 'fill-slate-100 text-[10px] font-medium'}
        style={{ paintOrder: 'stroke', stroke: '#070b18', strokeWidth: 3 }}
      >
        {label}
      </text>
    </g>
  )
}

function a11y(c: OracleComponent, select: () => void, onKey: (e: KeyboardEvent) => void) {
  return {
    role: 'button',
    tabIndex: 0,
    'aria-label': `${c.name}. ${c.description.split('. ')[0]}.`,
    onClick: (e: MouseEvent) => {
      e.stopPropagation()
      select()
    },
    onKeyDown: onKey,
    onMouseEnter: () => useExplorerStore.getState().setHovered(c.id),
    onMouseLeave: () => useExplorerStore.getState().setHovered(null),
    onFocus: () => useExplorerStore.getState().setHovered(c.id),
    onBlur: () => useExplorerStore.getState().setHovered(null),
    style: { cursor: 'pointer', outline: 'none' },
  }
}

/** Little grid of blocks inside the buffer cache; the EMP block changes colour. */
function BlockGrid({ x, y, w, h, block, grid }: { x: number; y: number; w: number; h: number; block: string; grid: GridConfig }) {
  const cols = grid.cols
  const rows = GRID_ROWS
  const cw = (w - 8) / cols
  const ch = (h - 8) / rows
  const targetCol = GRID_TARGET_COL
  const targetRow = rows - 1
  const targetColor =
    block === 'dirty' ? '#ff3b4e' : block === 'loaded' || block === 'hit' ? '#35d07f' : block === 'absent' ? '#1b2a4a' : '#3f86e8'
  return (
    <g aria-hidden="true">
      {Array.from({ length: cols * rows }, (_, i) => {
        const col = i % cols
        const row = Math.floor(i / cols)
        const isTarget = col === targetCol && row === targetRow
        const shade = ((col * 7 + row * 3) % 5) / 10
        return (
          <rect
            key={i}
            x={x + 4 + col * cw + 1}
            y={y + 4 + row * ch + 1}
            width={cw - 2}
            height={ch - 2}
            rx={1.5}
            fill={isTarget ? targetColor : grid.baseColor ? grid.baseColor : `rgba(79,157,255,${0.35 + shade})`}
            fillOpacity={!isTarget && grid.baseColor ? 0.45 + shade : undefined}
            className={isTarget && block !== 'absent' && block !== 'present' && block !== 'written' ? 'oae-pulse' : undefined}
          />
        )
      })}
    </g>
  )
}

function Connection2D({ from, to, hiddenUntilUsed, anchor }: { id: string; from: string; to: string; hiddenUntilUsed: boolean; anchor: Anchor }) {
  const visible = useExplorerStore((s) => isComponentVisible(s, from) && isComponentVisible(s, to))
  const gone = useExplorerStore((s) => getAvailability(s, from) === 'absent' || getAvailability(s, to) === 'absent')
  const lit = useExplorerStore((s) => stepUsesPair(getCurrentStep(s), from, to))
  const running = useExplorerStore((s) => s.stepIndex >= 0)
  const d = useMemo(() => curvePath(anchor(from), anchor(to)), [from, to, anchor])
  if (!visible || gone || (hiddenUntilUsed && !lit)) return null
  return (
    <path
      d={d}
      fill="none"
      stroke={lit ? '#e7f6ff' : '#7aa2ff'}
      strokeOpacity={lit ? 0.95 : running ? 0.12 : 0.3}
      strokeWidth={lit ? 2.5 : 1.2}
      aria-hidden="true"
    />
  )
}

/** The packet: moves along the step path using the same progress value as the 3D view. */
function Packet2D({ anchor }: { anchor: Anchor }) {
  const step = useExplorerStore((s) => getCurrentStep(s))
  const pathRef = useRef<SVGPathElement>(null)
  const dotRef = useRef<SVGGElement>(null)
  const d = useMemo(() => {
    if (!step) return ''
    if (step.packetPath.length < 2) {
      const [x, y] = anchor(step.packetPath[0] ?? step.highlight[0], step)
      return `M${x},${y - 22} L${x},${y - 22.01}`
    }
    return step.packetPath
      .slice(0, -1)
      .map((id, i) => curvePath(anchor(id, step), anchor(step.packetPath[i + 1], step)))
      .map((seg, i) => (i === 0 ? seg : seg.replace(/^M[^Q]+/, 'L' + seg.slice(1, seg.indexOf(' Q')) + ' ')))
      .join(' ')
  }, [step, anchor])

  useEffect(() => {
    let raf = 0
    const tick = () => {
      const p = pathRef.current
      const g = dotRef.current
      if (p && g) {
        const len = p.getTotalLength()
        const pt = p.getPointAtLength(len * Math.min(1, Math.max(0, packetState.progress)))
        g.setAttribute('transform', `translate(${pt.x.toFixed(1)},${pt.y.toFixed(1)})`)
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [d])

  if (!step) return null
  const color = step.packetColor ?? '#bff3ff'
  const cube = step.packetShape === 'cube'
  return (
    <g aria-hidden="true">
      <path ref={pathRef} d={d} fill="none" stroke="none" />
      <g ref={dotRef}>
        {cube ? <rect x={-6} y={-6} width={12} height={12} rx={2} fill={color} filter="url(#glow)" /> : <circle r={6} fill={color} filter="url(#glow)" />}
        <text y={-12} textAnchor="middle" className="text-[10px] font-semibold" fill={color} style={{ paintOrder: 'stroke', stroke: '#070b18', strokeWidth: 3 }}>
          {step.packetLabel}
        </text>
      </g>
    </g>
  )
}

import { BaseEdge, EdgeLabelRenderer, type Edge, type EdgeProps } from '@xyflow/react'
import type { Point, RoutedEdge } from '../domain/layout'

/** Held and did-not-hold; neither may match a legend colour, or an outcome would read as a kind of schema element. */
export const PASS = '#a3e635'
export const FAIL = '#f43f5e'

/** Whether a node or edge is in the highlight, and if the engine reached it, whether it held. */
export type Emphasis = 'none' | 'off' | 'on' | 'unreached'

/** `tone` keeps the edge in its kind's colour and moves the outcome into a ✓ or ✗ on its label. */
export type RoutedEdgeData = { route?: RoutedEdge; text?: string; dashed: boolean; emphasis: Emphasis; outcome?: boolean; tone?: string }

export const outcomeGlyph = (held: boolean) => (held ? '✓' : '✗')

const CORNER = 8

/** Polyline through ELK's route with rounded corners. */
function routePath(points: Point[]): string {
  const [first, ...rest] = points
  if (!first) return ''
  let d = `M ${first.x} ${first.y}`
  rest.forEach((p, i) => {
    const prev = points[i]!
    const next = rest[i + 1]
    if (!next) return void (d += ` L ${p.x} ${p.y}`)
    const r = Math.min(CORNER, Math.hypot(p.x - prev.x, p.y - prev.y) / 2, Math.hypot(next.x - p.x, next.y - p.y) / 2)
    const toward = (a: Point, b: Point): Point => {
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
      return { x: a.x + ((b.x - a.x) / len) * r, y: a.y + ((b.y - a.y) / len) * r }
    }
    const a = toward(p, prev)
    const b = toward(p, next)
    d += ` L ${a.x} ${a.y} Q ${p.x} ${p.y} ${b.x} ${b.y}`
  })
  return d
}

/** Draws the route ELK computed, and its label at the spot ELK reserved, so neither lands on a node. */
function ElkEdge({ id, data, markerEnd, style }: EdgeProps<Edge<RoutedEdgeData>>) {
  if (!data?.route) return null
  const { route, text, dashed, emphasis, outcome, tone } = data
  const outcomeColor = outcome === undefined ? undefined : outcome ? PASS : FAIL
  const stroke = tone ?? outcomeColor ?? '#8a90a2'
  const opacity = emphasis === 'off' ? 0.15 : 1
  return (
    <>
      <BaseEdge
        id={id}
        path={routePath(route.points)}
        markerEnd={markerEnd}
        style={{ ...style, stroke, strokeWidth: outcome === undefined ? (tone ? 1.5 : 1) : 2.5, strokeDasharray: dashed ? '6 4' : undefined, opacity }}
      />
      {text && route.label && (
        <EdgeLabelRenderer>
          <div
            className="absolute rounded bg-[#14161d] px-1 text-center text-[11px] leading-4 whitespace-nowrap text-slate-300"
            style={{
              transform: `translate(${route.label.x}px, ${route.label.y}px)`,
              width: route.label.width,
              height: route.label.height,
              opacity,
            }}
          >
            {tone && outcome !== undefined && <span className="font-bold" style={{ color: outcomeColor }}>{outcomeGlyph(outcome)} </span>}
            {text}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  )
}

export const edgeTypes = { routed: ElkEdge }

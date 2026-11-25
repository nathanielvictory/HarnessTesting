import { useLayoutEffect, useMemo, useRef } from 'react';
import { nodeLabel } from './labels';
import type { WorkItemDetail, WorkNode } from './types';

interface Props {
  detail: WorkItemDetail;
  selectedId?: number;
  expanded: boolean;
  selectNode: (id: number) => void;
}

const cardWidth = 122;
const cardHeight = 48;
const column = 132;
const row = 78;
const padding = 8;

interface Point {
  x: number;
  y: number;
}

function layoutGraph(detail: WorkItemDetail) {
  const children = new Map<number, number[]>();
  const childrenIds = new Set<number>();
  for (const edge of [...detail.transitions].sort((a, b) => a.outbound_order - b.outbound_order)) {
    if (edge.outcome === 'rollback' || childrenIds.has(edge.to_node_id)) continue;
    const targets = children.get(edge.from_node_id) ?? [];
    targets.push(edge.to_node_id);
    children.set(edge.from_node_id, targets);
    childrenIds.add(edge.to_node_id);
  }

  const positions = new Map<number, Point>();
  const placed = new Set<number>();
  let lane = 0;
  let levels = 0;
  function place(id: number, depth: number) {
    placed.add(id);
    levels = Math.max(levels, depth + 1);
    const next = (children.get(id) ?? []).filter(child => !placed.has(child));
    const left = lane;
    for (const child of next) place(child, depth + 1);
    if (!next.length) lane++;
    const x = padding + cardWidth / 2 + column * (left + lane - 1) / 2;
    positions.set(id, { x, y: padding + depth * row });
  }

  const roots = detail.nodes.filter(node => !childrenIds.has(node.id));
  for (const node of roots) place(node.id, 0);
  for (const node of detail.nodes) {
    if (!placed.has(node.id)) place(node.id, 0);
  }

  const width = 2 * padding + cardWidth + Math.max(0, lane - 1) * column;
  const edgeGutter = detail.transitions.some(edge => edge.outcome === 'rollback') ? 20 : 0;
  return { positions, width: width + edgeGutter, edgeRail: width - 3,
    height: 2 * padding + cardHeight + Math.max(0, levels - 1) * row };
}

function drawArrow(context: CanvasRenderingContext2D, point: Point, direction: 'down' | 'left') {
  context.beginPath();
  context.moveTo(point.x, point.y);
  if (direction === 'down') {
    context.lineTo(point.x - 3.5, point.y - 5);
    context.lineTo(point.x + 3.5, point.y - 5);
  } else {
    context.lineTo(point.x + 5, point.y - 3.5);
    context.lineTo(point.x + 5, point.y + 3.5);
  }
  context.closePath();
  context.fill();
}

function statusLabel(node: WorkNode, ready: boolean) {
  if (ready) return 'Ready';
  if (node.status === 'superseded') return 'Superseded';
  if (node.status === 'done') return 'Complete';
  return 'Pending approval';
}

export function GraphHistory({ detail, selectedId, expanded, selectNode }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { positions, width, height, edgeRail } = useMemo(() => layoutGraph(detail), [detail]);

  useLayoutEffect(() => {
    const element = canvas.current;
    const context = element?.getContext('2d');
    if (!element || !context) return;
    const scale = window.devicePixelRatio || 1;
    element.width = Math.round(width * scale);
    element.height = Math.round(height * scale);
    context.scale(scale, scale);
    context.lineWidth = 1.5;

    for (const edge of detail.transitions) {
      const from = positions.get(edge.from_node_id);
      const to = positions.get(edge.to_node_id);
      if (!from || !to) continue;
      const rollback = edge.outcome === 'rollback';
      const color = rollback ? '#a06c38' : '#7088a3';
      context.strokeStyle = color;
      context.fillStyle = color;
      context.setLineDash(edge.status === 'pending' ? [3, 3] : []);
      context.beginPath();
      if (rollback) {
        const start = from.y + cardHeight / 2;
        const end = to.y + cardHeight / 2;
        context.moveTo(from.x + cardWidth / 2, start);
        context.lineTo(edgeRail, start);
        context.lineTo(edgeRail, end);
        context.lineTo(to.x + cardWidth / 2 + 1, end);
        context.stroke();
        drawArrow(context, { x: to.x + cardWidth / 2 + 1, y: end }, 'left');
      } else {
        const start = from.y + cardHeight;
        const middle = (start + to.y) / 2;
        context.moveTo(from.x, start);
        context.lineTo(from.x, middle);
        context.lineTo(to.x, middle);
        context.lineTo(to.x, to.y);
        context.stroke();
        drawArrow(context, to, 'down');
      }
    }
  }, [detail.transitions, positions, width, height, edgeRail]);

  return <aside className="history" id="work-item-history" data-expanded={expanded} aria-label="Workflow graph">
    <h3>Workflow graph</h3>
    <div className="graph-viewport">
      <div className="graph-canvas" style={{ width, height }}>
        <canvas ref={canvas} aria-hidden="true" style={{ width, height }} />
        {detail.nodes.map(node => {
          const position = positions.get(node.id);
          if (!position) return null;
          const ready = detail.ready_node_ids.includes(node.id);
          return <button type="button" key={node.id} className="graph-node"
            style={{ left: position.x - cardWidth / 2, top: position.y, width: cardWidth, height: cardHeight }}
            aria-current={node.id === selectedId ? 'step' : undefined} data-ready={ready} data-status={node.status}
            onClick={() => selectNode(node.id)}>
            <strong>{nodeLabel(node)}</strong>
            <span>#{node.id} · {statusLabel(node, ready)}</span>
          </button>;
        })}
      </div>
    </div>
    <div className="graph-legend">
      <span><i /> Approved</span><span><i className="pending" /> Pending</span>
      {detail.transitions.some(edge => edge.outcome === 'rollback') && <span><i className="rollback" /> Rollback</span>}
    </div>
  </aside>;
}

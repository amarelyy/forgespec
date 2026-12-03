import { useEffect, useMemo, useState } from 'react';
import { Background, BackgroundVariant, BaseEdge, ConnectionMode, Controls, EdgeLabelRenderer, getSmoothStepPath, Handle, Position, ReactFlow, useNodesState } from '@xyflow/react';
import type { Connection, Edge, EdgeProps, Node, NodeProps } from '@xyflow/react';
import type { BomItem } from '../index';
import { CARD_W, cardSpecs, Lane, Point, RAIL_H, railLabel } from './layout';

type RailNode = Node<{ rail: string; width: number }, 'rail'>;
type PartNode = Node<{ item: BomItem }, 'part'>;
type WireEdge = Edge<{ left: number; right: number; tone: string }, 'wire'>;
/** A wire drawn straight between two parts (not via a rail), so parts can be chained into a circuit. */
type LinkEdge = Edge<{ selected: boolean; canEdit: boolean; onRemove: () => void }, 'link'>;

const railId = (rail: string) => `rail:${rail}`;

function Rail({ data }: NodeProps<RailNode>) {
  return (
    <div className="ws-rail" style={{ width: data.width, height: RAIL_H }}>
      <span className="ws-rail-name">{railLabel(data.rail)}</span>
      <Handle type="source" position={Position.Bottom} className="ws-rail-handle" />
    </div>
  );
}

function Part({ data, selected }: NodeProps<PartNode>) {
  const { item } = data;
  const status = item.compatibility.status;
  return (
    <div className={`ws-part is-${status}${selected ? ' is-sel' : ''}`} style={{ width: CARD_W }}>
      {/* Top takes the rail's wire. In loose connection mode every port can start or end a part-to-part wire. */}
      <Handle id="t" type="target" position={Position.Top} className="ws-port" />
      <Handle id="ts" type="source" position={Position.Top} className="ws-port" />
      <Handle id="l" type="source" position={Position.Left} className="ws-port" />
      <Handle id="r" type="source" position={Position.Right} className="ws-port" />
      <Handle id="b" type="source" position={Position.Bottom} className="ws-port" />
      <span className="ws-part-top">
        <b>{item.designator || 'Part'}</b>
        <span className={`ws-dot is-${status}`} title={status === 'ok' ? 'Compatible' : status} />
      </span>
      <strong className="mono">{item.component.mpn}</strong>
      <small>{cardSpecs(item).join(' | ') || 'No specs'}</small>
      <small>
        Qty {item.quantity}
        {status !== 'ok' && <em>{status === 'error' ? 'Error' : 'Warning'}</em>}
        {item.component.supply_risk.level !== 'none' && <em>Supply risk</em>}
      </small>
    </div>
  );
}

/** Orthogonal tap: down from the rail directly above the part, like a bus on a schematic. */
function Wire({ sourceY, targetX, targetY, data }: EdgeProps<WireEdge>) {
  const tap = Math.min(Math.max(targetX, data!.left + 14), data!.right - 14);
  const mid = (sourceY + targetY) / 2;
  return <BaseEdge className={`ws-wire is-${data!.tone}`} path={`M ${tap},${sourceY} V ${mid} H ${targetX} V ${targetY}`} />;
}

function LinkWire({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data }: EdgeProps<LinkEdge>) {
  const [path, labelX, labelY] = getSmoothStepPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition, borderRadius: 10 });
  return (
    <>
      <BaseEdge className={`ws-linkwire${data!.selected ? ' is-sel' : ''}`} path={path} interactionWidth={22} />
      {data!.selected && data!.canEdit && (
        <EdgeLabelRenderer>
          <button
            type="button"
            className="ws-unlink nodrag nopan"
            style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}
            aria-label="Remove this wire"
            title="Remove this wire"
            onClick={data!.onRemove}
          >
            &times;
          </button>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

const nodeTypes = { rail: Rail, part: Part };
const edgeTypes = { wire: Wire, link: LinkWire };

/** Which sides of two parts a wire joins: across when they sit side by side, up and down when they are stacked. */
function sides(a: Point, b: Point): [string, string] {
  const dx = b.x - a.x;
  if (dx >= CARD_W) return ['r', 'l'];
  if (dx <= -CARD_W) return ['l', 'r'];
  return b.y >= a.y ? ['b', 't'] : ['ts', 'b'];
}

interface Props {
  lanes: Lane[];
  selected: string | null;
  canEdit: boolean;
  onSelect: (id: string | null) => void;
  /** Wires drawn straight between two parts: pairs of BOM item ids. */
  links: [string, string][];
  onWire: (itemId: string, rail: string) => void;
  onLink: (a: string, b: string) => void;
  onUnlink: (a: string, b: string) => void;
  onMove: (itemId: string, position: Point) => void;
}

export function BoardCanvas({ lanes, selected, canEdit, links, onSelect, onWire, onLink, onUnlink, onMove }: Props) {
  const [selLink, setSelLink] = useState<string | null>(null);
  const computed = useMemo<(RailNode | PartNode)[]>(
    () =>
      lanes.flatMap((lane) => [
        { id: railId(lane.rail), type: 'rail' as const, position: { x: lane.x, y: lane.y }, data: { rail: lane.rail, width: lane.width }, draggable: false, selectable: false },
        ...lane.parts.map(({ item, position }) => ({ id: item.id, type: 'part' as const, position, data: { item }, selected: item.id === selected })),
      ]),
    [lanes, selected],
  );
  const [nodes, setNodes, onNodesChange] = useNodesState(computed);
  // Keep React Flow's measurements while taking new data and positions.
  useEffect(() => {
    setNodes((old) => computed.map((n) => ({ ...old.find((o) => o.id === n.id), ...n }) as RailNode | PartNode));
  }, [computed, setNodes]);

  const railWires: WireEdge[] = lanes.flatMap((lane) =>
    lane.parts.map(({ item }) => ({
      id: `wire:${item.id}`,
      type: 'wire' as const,
      source: railId(lane.rail),
      target: item.id,
      targetHandle: 't',
      data: { left: lane.x, right: lane.x + lane.width, tone: item.id === selected && item.compatibility.status === 'ok' ? 'sel' : item.compatibility.status },
      selectable: false,
    })),
  );

  // Part-to-part wires follow the parts as they are dragged.
  const at = (id: string) => nodes.find((n) => n.id === id)?.position;
  const linkWires: LinkEdge[] = links.flatMap(([a, b]) => {
    const pa = at(a);
    const pb = at(b);
    if (!pa || !pb) return [];
    const [from, to] = sides(pa, pb);
    const id = `link:${a}:${b}`;
    return [{ id, type: 'link' as const, source: a, target: b, sourceHandle: from, targetHandle: to, data: { selected: id === selLink, canEdit, onRemove: () => (setSelLink(null), onUnlink(a, b)) } }];
  });
  const edges: (WireEdge | LinkEdge)[] = [...railWires, ...linkWires];

  const connect = ({ source, target }: Connection) => {
    if (!source || !target || source === target) return;
    const rail = [source, target].find((id) => id.startsWith('rail:'));
    const other = rail === source ? target : source;
    if (rail) {
      if (!other.startsWith('rail:')) onWire(other, rail.slice(5));
    } else onLink(source, target);
  };

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      onNodesChange={onNodesChange}
      onNodeClick={(_, n) => (setSelLink(null), n.type === 'part' && onSelect(n.id))}
      onEdgeClick={(_, e) => e.type === 'link' && (onSelect(null), setSelLink(e.id))}
      onPaneClick={() => (setSelLink(null), onSelect(null))}
      onNodeDragStop={(_, n) => onMove(n.id, n.position)}
      onConnect={connect}
      nodesConnectable={canEdit}
      connectionMode={ConnectionMode.Loose}
      deleteKeyCode={null}
      connectionRadius={48}
      fitView
      fitViewOptions={{ padding: { top: '70px', right: '24px', bottom: '24px', left: '24px' }, maxZoom: 1.1 }}
      minZoom={0.3}
    >
      <Background variant={BackgroundVariant.Dots} gap={20} size={1.4} />
      <Controls showInteractive={false} position="bottom-left" />
    </ReactFlow>
  );
}

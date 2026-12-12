import { useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import {
  Background,
  BackgroundVariant,
  BaseEdge,
  ConnectionLineType,
  ConnectionMode,
  Controls,
  EdgeLabelRenderer,
  getSmoothStepPath,
  Handle,
  NodeResizer,
  Position,
  ReactFlow,
  useNodesState,
  useReactFlow,
} from '@xyflow/react';
import type { Connection, Edge, EdgeProps, FinalConnectionState, Node, NodeProps, ReactFlowInstance } from '@xyflow/react';
import type { BomItem } from '../index';
import { CARD_W, Lane, MIN_RAIL, Point, RAIL_H, railLabel } from './layout';
import { onBoard, Pcb, PCB_COLORS, Silk } from './pcb';
import { isJoint, JOINT } from './wiring';

type RailNode = Node<{ rail: string; width: number; x: number; picked?: boolean; color?: string; onResize: (rail: string, x: number, width: number) => void }, 'rail'>;
type PcbNode = Node<{ pcb: Pcb; picked: boolean; canEdit: boolean; onResize: (id: string, box: { x: number; y: number; w: number; h: number }) => void }, 'pcb'>;
type SilkNode = Node<{ silk: Silk; picked: boolean }, 'silk'>;
type AnyNode = RailNode | PartNode | JointNode | PcbNode | SilkNode;
/** How far a wire has been pushed from where it would run by itself. */
export interface Shift {
  dx: number;
  dy: number;
}
type Shiftable = { shift?: Shift; onShift?: (dx: number, dy: number) => void };
type PartNode = Node<{ item: BomItem; rot: number }, 'part'>;

/** Turning a part: its ports go round with it, clockwise in quarter turns. */
const SIDES = [Position.Top, Position.Right, Position.Bottom, Position.Left];
const turn = (side: Position, rot: number) => SIDES[(SIDES.indexOf(side) + Math.round(rot / 90) + 4) % 4]!;
/** A part turned on its side is narrower and taller. */
export const TALL_W = 132;
const partWidth = (rot: number) => (rot % 180 ? TALL_W : CARD_W);
const STATE_LABEL = { ok: 'Match', warning: 'Warning', error: 'Error' } as const;
/** The port id that faces `side` once the part is turned by `rot`; top has a target and a source port. */
function portFacing(side: Position, rot: number, role: 'source' | 'target'): string {
  const base = turn(side, -rot);
  return base === Position.Top ? (role === 'target' ? 't' : 'ts') : base === Position.Left ? 'l' : base === Position.Right ? 'r' : 'b';
}
/** A dot where wires meet. Drag it to move; drag from its middle to run another wire from it. */
type JointNode = Node<{ picked: boolean; canEdit: boolean; onRemove: () => void }, 'joint'>;
/** A part's wire down from a rail. The main rail's wire is fixed; a wire to an extra rail can be selected and removed. */
type WireEdge = Edge<{ left: number; right: number; tone: string; extra?: boolean; selected?: boolean; canEdit?: boolean; onRemove?: () => void; net?: boolean; dim?: boolean } & Shiftable, 'wire'>;
/** A wire drawn straight between two parts (not via a rail), so parts can be chained into a circuit. */
type LinkEdge = Edge<{ selected: boolean; canEdit: boolean; onRemove: () => void; net?: boolean; dim?: boolean } & Shiftable, 'link'>;

/** What a wire looks like while a net is lit: the wires in it are bold, the rest step back. */
const netClass = (d: { net?: boolean; dim?: boolean }) => `${d.net ? ' is-net' : ''}${d.dim ? ' is-dim' : ''}`;

const railId = (rail: string) => `rail:${rail}`;

function Rail({ data }: NodeProps<RailNode>) {
  const flow = useReactFlow();
  // Drag either end to change the rail's length. The thickness stays the same.
  const stretch = (side: 'left' | 'right') => (e: ReactPointerEvent<HTMLSpanElement>) => {
    e.stopPropagation();
    e.preventDefault();
    const grip = e.currentTarget;
    grip.setPointerCapture(e.pointerId);
    const zoom = flow.getViewport().zoom;
    const { clientX: startX } = e;
    const { width: w0, x: x0 } = data;
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) / zoom;
      if (side === 'right') data.onResize(data.rail, x0, Math.max(MIN_RAIL, w0 + dx));
      else {
        const w = Math.max(MIN_RAIL, w0 - dx);
        data.onResize(data.rail, x0 + (w0 - w), w);
      }
    };
    const up = () => {
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', up);
      grip.removeEventListener('pointercancel', up);
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up);
    grip.addEventListener('pointercancel', up);
  };

  return (
    <div
      className={`ws-rail${data.picked ? ' is-picked' : ''}`}
      style={{ width: data.width, height: RAIL_H, ...(data.color ? { ['--rail' as string]: data.color } : {}) }}
      title="Click for its settings and to light up its wires. Drag anywhere on it to move it with its parts. Drag an end to change its length."
    >
      <span className="ws-rail-grip is-left nodrag nopan" onPointerDown={stretch('left')} aria-hidden="true" />
      <span className="ws-rail-name">{railLabel(data.rail)}</span>
      <span className="ws-rail-grip is-right nodrag nopan" onPointerDown={stretch('right')} aria-hidden="true" />
      <Handle type="source" position={Position.Bottom} className="ws-rail-handle" />
    </div>
  );
}

function Part({ data, selected }: NodeProps<PartNode>) {
  const { item, rot } = data;
  const status = item.compatibility.status;
  const pin = turn(Position.Top, rot);
  return (
    <div className={`ws-part is-${status}${selected ? ' is-sel' : ''}${rot % 180 ? ' is-tall' : ''}`} data-pin={rot ? pin : undefined} style={{ width: partWidth(rot) }} title={rot ? `Turned ${rot}°` : undefined}>
      {/* The pin side (top until the part is turned) takes the rail's wire. In loose mode every port can start or end a wire. */}
      <Handle id="t" type="target" position={pin} className="ws-port is-pin" />
      <Handle id="ts" type="source" position={pin} className="ws-port is-pin" />
      <Handle id="l" type="source" position={turn(Position.Left, rot)} className="ws-port" />
      <Handle id="r" type="source" position={turn(Position.Right, rot)} className="ws-port" />
      <Handle id="b" type="source" position={turn(Position.Bottom, rot)} className="ws-port" />
      {/* Only what tells parts apart on the board: does it fit, what is it, how many. The rest lives in the side panel. */}
      <span className={`ws-part-state is-${status}`}>
        <span className={`ws-dot is-${status}`} aria-hidden="true" />
        {STATE_LABEL[status]}
      </span>
      <strong className="mono">{item.component.mpn}</strong>
      {item.quantity > 1 && (
        <span className="ws-part-qty" aria-label={`Quantity ${item.quantity}`}>
          &times;{item.quantity}
        </span>
      )}
    </div>
  );
}

function Joint({ data }: NodeProps<JointNode>) {
  return (
    <div className={`ws-joint${data.picked ? ' is-picked' : ''}`} style={{ width: JOINT, height: JOINT }} title="Joint: drag the ring to move it, drag from the middle to run another wire from here">
      <Handle id="t" type="target" position={Position.Top} className="ws-jport" />
      <Handle id="ts" type="source" position={Position.Top} className="ws-jport" />
      <Handle id="l" type="source" position={Position.Left} className="ws-jport" />
      <Handle id="r" type="source" position={Position.Right} className="ws-jport" />
      <Handle id="b" type="source" position={Position.Bottom} className="ws-jport" />
      {data.picked && data.canEdit && (
        <button type="button" className="ws-unlink ws-joint-x nodrag nopan" aria-label="Remove this joint" title="Remove this joint" onClick={data.onRemove}>
          &times;
        </button>
      )}
    </div>
  );
}

/** A board under the parts. Drag it and everything on it comes along; pick it to resize it from its corners. */
function PcbBoard({ id, data }: NodeProps<PcbNode>) {
  const { pcb } = data;
  return (
    <div className={`ws-pcb is-${pcb.color}${data.picked ? ' is-picked' : ''}`} style={{ ['--pcb' as string]: PCB_COLORS[pcb.color] }}>
      {data.canEdit && (
        <NodeResizer
          isVisible={data.picked}
          minWidth={160}
          minHeight={120}
          lineClassName="ws-pcb-line"
          handleClassName="ws-pcb-handle"
          onResizeEnd={(_, p) => data.onResize(id, { x: Math.round(p.x), y: Math.round(p.y), w: Math.round(p.width), h: Math.round(p.height) })}
        />
      )}
      <span className="ws-pcb-name">{pcb.name}</span>
      <i className="ws-pcb-hole is-tl" aria-hidden="true" />
      <i className="ws-pcb-hole is-tr" aria-hidden="true" />
      <i className="ws-pcb-hole is-bl" aria-hidden="true" />
      <i className="ws-pcb-hole is-br" aria-hidden="true" />
    </div>
  );
}

function SilkText({ data }: NodeProps<SilkNode>) {
  return (
    <div className={`ws-silk is-${data.silk.tone}${data.picked ? ' is-picked' : ''}`} style={{ fontSize: data.silk.size }}>
      {data.silk.text || 'Text'}
    </div>
  );
}

/** An invisible, wide copy of a wire under the pointer: lets a wire end be dropped onto it. */
const Hit = ({ id, path }: { id: string; path: string }) => <path className="ws-hit" data-wire={id} d={path} />;

/** A grip on a selected wire: drag it to push the wire sideways or up and down, wherever it should run. */
function ShiftGrip({ x, y, shift, axis = 'both', onShift }: { x: number; y: number; shift: Shift | undefined; axis?: 'both' | 'x' | 'y'; onShift: (dx: number, dy: number) => void }) {
  const flow = useReactFlow();
  const down = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.preventDefault();
    const grip = e.currentTarget;
    grip.setPointerCapture(e.pointerId);
    const zoom = flow.getViewport().zoom;
    const start = { x: e.clientX, y: e.clientY, dx: shift?.dx ?? 0, dy: shift?.dy ?? 0 };
    const snap = (v: number) => Math.round(v / 10) * 10;
    const move = (ev: PointerEvent) => onShift(axis === 'y' ? start.dx : snap(start.dx + (ev.clientX - start.x) / zoom), axis === 'x' ? start.dy : snap(start.dy + (ev.clientY - start.y) / zoom));
    const up = () => {
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', up);
      grip.removeEventListener('pointercancel', up);
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up);
    grip.addEventListener('pointercancel', up);
  };
  return (
    <EdgeLabelRenderer>
      <button
        type="button"
        className="ws-shift nodrag nopan"
        style={{ transform: `translate(-50%, -50%) translate(${x}px, ${y}px)` }}
        aria-label="Move this wire"
        title="Drag to move this wire"
        onPointerDown={down}
      >
        <span aria-hidden="true">&#10021;</span>
      </button>
    </EdgeLabelRenderer>
  );
}

function RemoveButton({ x, y, onClick }: { x: number; y: number; onClick: () => void }) {
  return (
    <EdgeLabelRenderer>
      <button
        type="button"
        className="ws-unlink nodrag nopan"
        style={{ transform: `translate(-50%, -50%) translate(${x}px, ${y}px)` }}
        aria-label="Remove this wire"
        title="Remove this wire"
        onClick={onClick}
      >
        &times;
      </button>
    </EdgeLabelRenderer>
  );
}

/** Orthogonal tap: down from the rail directly above the part, like a bus on a schematic. */
function Wire({ id, sourceY, targetX, targetY, targetPosition, data }: EdgeProps<WireEdge>) {
  const d = data!;
  const tap = Math.min(Math.max(targetX + (d.shift?.dx ?? 0), d.left + 14), d.right - 14);
  const dy = d.shift?.dy ?? 0;
  // Down from the rail, then round to the side the part's pin faces and in, square corners only.
  const tone = d.extra || d.selected ? 'extra' : d.tone;
  let path: string;
  let mid: number;
  if (targetPosition === Position.Left || targetPosition === Position.Right) {
    const ax = targetX + (targetPosition === Position.Left ? -26 : 26);
    mid = sourceY + 30 + dy;
    path = `M ${tap},${sourceY} V ${mid} H ${ax} V ${targetY} H ${targetX}`;
  } else if (targetPosition === Position.Bottom) {
    const ax = targetX - CARD_W / 2 - 26;
    mid = sourceY + 30 + dy;
    path = `M ${tap},${sourceY} V ${mid} H ${ax} V ${targetY + 26} H ${targetX} V ${targetY}`;
  } else {
    mid = (sourceY + targetY) / 2 + dy;
    path = `M ${tap},${sourceY} V ${mid} H ${targetX} V ${targetY}`;
  }
  return (
    <>
      <Hit id={id} path={path} />
      <BaseEdge className={`ws-wire is-${d.tone}${d.extra ? ' is-extra' : ''}${d.selected ? ' is-picked' : ''}${netClass(d)}`} path={path} interactionWidth={22} />
      {/* Dots where the wire leaves the rail and where it lands on the part, like the junctions on a schematic. */}
      <circle className={`ws-junction is-${tone}${netClass(d)}`} cx={tap} cy={sourceY} r={4.5} />
      <circle className={`ws-junction is-${tone}${netClass(d)}`} cx={targetX} cy={targetY} r={3.5} />
      {d.selected && d.canEdit && d.onShift && <ShiftGrip x={(tap + targetX) / 2} y={mid} shift={d.shift} onShift={d.onShift} />}
      {d.extra && d.selected && d.canEdit && <RemoveButton x={(tap + targetX) / 2 + 28} y={mid} onClick={d.onRemove!} />}
    </>
  );
}

function LinkWire({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data }: EdgeProps<LinkEdge>) {
  // Square corners, like a schematic: the wire only ever runs along or across.
  const base = { sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition, borderRadius: 0, offset: 24 };
  const [, bx, by] = getSmoothStepPath(base);
  // A wire leaving sideways has its upright run moved left or right; one leaving up or down has its crossbar moved up or down.
  const sideways = sourcePosition === Position.Left || sourcePosition === Position.Right;
  const cx = bx + (sideways ? data!.shift?.dx ?? 0 : 0);
  const cy = by + (sideways ? 0 : data!.shift?.dy ?? 0);
  const [path, labelX, labelY] = getSmoothStepPath({ ...base, centerX: cx, centerY: cy });
  return (
    <>
      <Hit id={id} path={path} />
      <BaseEdge className={`ws-linkwire${data!.selected ? ' is-sel' : ''}${netClass(data!)}`} path={path} interactionWidth={22} />
      <circle className={`ws-junction is-extra${netClass(data!)}`} cx={sourceX} cy={sourceY} r={3.5} />
      <circle className={`ws-junction is-extra${netClass(data!)}`} cx={targetX} cy={targetY} r={3.5} />
      {data!.selected && data!.canEdit && data!.onShift && <ShiftGrip x={labelX} y={labelY} shift={data!.shift} axis={sideways ? 'x' : 'y'} onShift={data!.onShift} />}
      {data!.selected && data!.canEdit && <RemoveButton x={labelX + 28} y={labelY} onClick={data!.onRemove} />}
    </>
  );
}

const nodeTypes = { rail: Rail, part: Part, joint: Joint, pcb: PcbBoard, silk: SilkText };
const edgeTypes = { wire: Wire, link: LinkWire };


/** Which sides of two ends a wire joins: across when they sit side by side, up and down when they are stacked. */
function sides(a: Point, aw: number, b: Point, bw: number): [Position, Position] {
  const ca = a.x + aw / 2;
  const cb = b.x + bw / 2;
  if (Math.abs(cb - ca) >= (aw + bw) / 2) return cb > ca ? [Position.Right, Position.Left] : [Position.Left, Position.Right];
  return b.y >= a.y ? [Position.Bottom, Position.Top] : [Position.Top, Position.Bottom];
}

interface Props {
  lanes: Lane[];
  selected: string | null;
  canEdit: boolean;
  /** Wires drawn straight between two parts or joints: pairs of BOM item ids and joint ids. */
  links: [string, string][];
  /** Joints: dots where wires meet, by id. */
  joints: Record<string, Point>;
  /** A wire end was dropped on the middle of the wire a-b: cut it there and join. */
  onTap: (from: string, a: string, b: string, at: Point) => void;
  /** A wire end was dropped on empty board: leave a joint there for other wires to meet. */
  onDrop: (from: string, at: Point) => void;
  onJointMove: (joint: string, position: Point) => void;
  onJointRemove: (joint: string) => void;
  /** Quarter turns of each part, in degrees, by BOM item id. */
  rotations: Record<string, number>;
  /** A part was wired to a rail (in addition to its own). */
  onWire: (itemId: string, rail: string) => void;
  onUnwire: (itemId: string, rail: string) => void;
  onLink: (a: string, b: string) => void;
  onUnlink: (a: string, b: string) => void;
  onSelect: (id: string | null) => void;
  onMove: (itemId: string, position: Point) => void;
  /** A rail was dragged: its new spot, and the new spots of the parts that moved with it. */
  onRailMove: (rail: string, position: Point, parts: Record<string, Point>) => void;
  onRailResize: (rail: string, x: number, width: number) => void;
  /** Where wires were pushed to, by wire id, and a wire being pushed. */
  shifts: Record<string, Shift>;
  onShift: (wireId: string, dx: number, dy: number) => void;
  /** Boards under the parts and text on the canvas. */
  pcbs: Pcb[];
  silks: Silk[];
  railColors: Record<string, string>;
  /** The rail, board or text whose settings are open ('rail:<name>', a board id or a text id). */
  picked: string | null;
  onPick: (nodeId: string | null) => void;
  onPcbResize: (id: string, box: { x: number; y: number; w: number; h: number }) => void;
  /** Several things moved at once (a board and what is on it), by node id. */
  onGroupMove: (moves: Record<string, Point>) => void;
}

export function BoardCanvas(props: Props) {
  const { lanes, selected, canEdit, links, joints, rotations, onTap, onDrop, onJointMove, onJointRemove, onSelect, onWire, onUnwire, onLink, onUnlink, onMove, onRailMove, onRailResize, shifts, onShift } = props;
  const { pcbs, silks, railColors, picked, onPick, onPcbResize, onGroupMove } = props;
  const [wireSel, setSelWire] = useState<string | null>(null);
  // What is lit: a wire or joint picked on the canvas, else a rail whose settings are open.
  const selWire = wireSel ?? (picked?.startsWith('rail:') ? picked : null);
  // Callbacks live in a ref so the nodes are not rebuilt every time the page re-renders.
  const cb = useRef({ onRailResize, onJointRemove, onPcbResize });
  cb.current = { onRailResize, onJointRemove, onPcbResize };

  const computed = useMemo<AnyNode[]>(
    () => [
      ...pcbs.map((b) => ({
        id: b.id,
        type: 'pcb' as const,
        position: { x: b.x, y: b.y },
        width: b.w,
        height: b.h,
        zIndex: -1,
        data: { pcb: b, picked: picked === b.id, canEdit, onResize: (pid: string, box: { x: number; y: number; w: number; h: number }) => cb.current.onPcbResize(pid, box) },
        selectable: false,
        deletable: false,
      })),
      ...lanes.flatMap((lane) => [
        {
          id: railId(lane.rail),
          type: 'rail' as const,
          position: { x: lane.x, y: lane.y },
          data: { rail: lane.rail, width: lane.width, x: lane.x, picked: picked === railId(lane.rail), color: railColors[lane.rail], onResize: (r: string, x: number, w: number) => cb.current.onRailResize(r, x, w) },
          draggable: true,
          selectable: false,
          deletable: false,
        },
        ...lane.parts.map(({ item, position }) => ({ id: item.id, type: 'part' as const, position, data: { item, rot: rotations[item.id] ?? 0 }, selected: item.id === selected, deletable: false })),
      ]),
      ...Object.entries(joints).map(([id, position]) => ({
        id,
        type: 'joint' as const,
        position,
        data: { picked: selWire === id, canEdit, onRemove: () => (setSelWire(null), cb.current.onJointRemove(id)) },
        selectable: false,
        deletable: false,
      })),
      ...silks.map((t) => ({ id: t.id, type: 'silk' as const, position: { x: t.x, y: t.y }, data: { silk: t, picked: picked === t.id }, selectable: false, deletable: false })),
    ],
    [lanes, joints, rotations, selected, selWire, canEdit, pcbs, silks, railColors, picked],
  );
  const [nodes, setNodes, onNodesChange] = useNodesState(computed);
  // Keep React Flow's measurements while taking new data and positions.
  useEffect(() => {
    setNodes((old) => computed.map((n) => ({ ...old.find((o) => o.id === n.id), ...n }) as AnyNode));
  }, [computed, setNodes]);

  // Dragging a rail carries the parts hanging from it: remember where they started, move them by the same amount.
  // A board carries whatever sits on it the same way.
  const carry = useRef<{ rail: string; board?: string; origin: Point; kids: Map<string, Point> } | null>(null);
  const kidsAt = (delta: Point) => {
    const out: Record<string, Point> = {};
    carry.current?.kids.forEach((p, id) => (out[id] = { x: p.x + delta.x, y: p.y + delta.y }));
    return out;
  };

  const laneOf = new Map(lanes.map((l) => [l.rail, l]));
  const railWires: WireEdge[] = lanes.flatMap((lane) =>
    lane.parts.flatMap(({ item }) => {
      const tone = item.id === selected && item.compatibility.status === 'ok' ? 'sel' : item.compatibility.status;
      const main: WireEdge = { id: `wire:${item.id}`, type: 'wire', source: railId(lane.rail), target: item.id, targetHandle: 't', data: { left: lane.x, right: lane.x + lane.width, tone, selected: `wire:${item.id}` === selWire, canEdit, shift: shifts[`wire:${item.id}`], onShift: (dx, dy) => onShift(`wire:${item.id}`, dx, dy) } };
      const extras = (item.extra_rails ?? [])
        .filter((r) => r !== item.rail && laneOf.has(r))
        .map((r): WireEdge => {
          const other = laneOf.get(r)!;
          const id = `xwire:${item.id}:${r}`;
          return {
            id,
            type: 'wire',
            source: railId(r),
            target: item.id,
            targetHandle: 't',
            data: { left: other.x, right: other.x + other.width, tone, extra: true, selected: id === selWire, canEdit, shift: shifts[id], onShift: (dx, dy) => onShift(id, dx, dy), onRemove: () => (setSelWire(null), onUnwire(item.id, r)) },
          };
        });
      return [main, ...extras];
    }),
  );

  // Part-to-part wires follow the parts as they are dragged.
  const at = (id: string) => nodes.find((n) => n.id === id)?.position;
  const linkWires: LinkEdge[] = links.flatMap(([a, b]) => {
    const pa = at(a);
    const pb = at(b);
    if (!pa || !pb) return [];
    const rotA = rotations[a] ?? 0;
    const rotB = rotations[b] ?? 0;
    const [sa, sb] = sides(pa, isJoint(a) ? JOINT : partWidth(rotA), pb, isJoint(b) ? JOINT : partWidth(rotB));
    const from = isJoint(a) ? portFacing(sa, 0, 'source') : portFacing(sa, rotA, 'source');
    const to = isJoint(b) ? portFacing(sb, 0, 'target') : portFacing(sb, rotB, 'target');
    const id = `link:${a}:${b}`;
    return [{ id, type: 'link' as const, source: a, target: b, sourceHandle: from, targetHandle: to, data: { selected: id === selWire, canEdit, shift: shifts[id], onShift: (dx, dy) => onShift(id, dx, dy), onRemove: () => (setSelWire(null), onUnlink(a, b)) } }];
  });
  const wires: (WireEdge | LinkEdge)[] = [...railWires, ...linkWires];

  // Light up everything electrically joined to the selected part or wire: walk from it along rails and wires.
  const edges = ((): (WireEdge | LinkEdge)[] => {
    const start = selected ? [selected] : selWire && (selWire.startsWith('rail:') || isJoint(selWire)) ? [selWire] : wires.filter((e) => e.id === selWire).flatMap((e) => [e.source, e.target]);
    if (!start.length) return wires;
    const seen = new Set(start);
    for (let grew = true; grew; ) {
      grew = false;
      for (const e of wires) {
        if (seen.has(e.source) !== seen.has(e.target)) {
          seen.add(e.source).add(e.target);
          grew = true;
        }
      }
    }
    return wires.map((e) => {
      const net = seen.has(e.source) && seen.has(e.target);
      return { ...e, data: { ...e.data!, net, dim: !net } } as WireEdge | LinkEdge;
    });
  })();

  const connect = ({ source, target }: Connection) => {
    if (!source || !target || source === target) return;
    const rail = [source, target].find((id) => id.startsWith('rail:'));
    const other = rail === source ? target : source;
    if (rail) {
      if (!other.startsWith('rail:') && !isJoint(other)) onWire(other, rail.slice(5));
    } else onLink(source, target);
  };

  // A wire end let go away from any port: onto another wire it joins that wire, on empty board it leaves a joint.
  const connectEnd = (event: MouseEvent | TouchEvent, state: FinalConnectionState) => {
    if (!canEdit || state.isValid || !state.fromNode || !state.from || !state.to) return;
    const from = state.fromNode.id;
    if (from.startsWith('rail:')) return;
    const at = state.to;
    if (Math.hypot(at.x - state.from.x, at.y - state.from.y) < 24) return; // a click on a port, not a drag
    const p = 'changedTouches' in event ? event.changedTouches[0] : event;
    const hit = p && typeof document.elementsFromPoint === 'function' ? document.elementsFromPoint(p.clientX, p.clientY).map((el) => el.getAttribute('data-wire')).find(Boolean) : null;
    const wire = hit ? wires.find((w) => w.id === hit) : undefined;
    if (!wire) return onDrop(from, at);
    if (wire.type === 'wire') {
      // A rail's wire: joining it puts the part on that rail too.
      if (!isJoint(from) && from !== wire.target) onWire(from, wire.source.slice(5));
    } else onTap(from, wire.source, wire.target, at);
  };

  // Keys on the canvas itself: Delete takes away the picked wire or joint, F fits the board, Esc lets go.
  const flowRef = useRef<ReactFlowInstance | null>(null);
  const keys = useRef<(e: KeyboardEvent) => void>(() => undefined);
  keys.current = (e) => {
    if (e.key === 'Escape') return setSelWire(null);
    if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      return void flowRef.current?.fitView({ padding: 0.15, maxZoom: 1.1, duration: 250 });
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && wireSel && canEdit) {
      e.preventDefault();
      if (isJoint(wireSel)) onJointRemove(wireSel);
      else {
        const w = wires.find((x) => x.id === wireSel);
        if (w?.type === 'link') onUnlink(w.source, w.target);
        else if (w?.type === 'wire' && w.data?.extra) onUnwire(w.target, w.source.slice(5));
      }
      setSelWire(null);
    }
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => !typing(e) && keys.current(e);
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  return (
    <ReactFlow
      onInit={(rf) => (flowRef.current = rf as unknown as ReactFlowInstance)}
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      onNodesChange={onNodesChange}
      onNodeClick={(_, n) => {
        setSelWire(n.type === 'joint' ? n.id : null);
        if (n.type === 'part') return onSelect(n.id);
        onSelect(null);
        onPick(n.type === 'joint' ? null : n.id);
      }}
      onEdgeClick={(_, e) => (onSelect(null), onPick(null), setSelWire(e.id))}
      onPaneClick={() => (setSelWire(null), onSelect(null), onPick(null))}
      onNodeDragStart={(_, n) => {
        if (n.type === 'pcb') {
          const b = pcbs.find((x) => x.id === n.id);
          if (!b) return;
          const size = (m: AnyNode) => ({ w: m.measured?.width ?? (m.type === 'rail' ? (m as RailNode).data.width : CARD_W), h: m.measured?.height ?? 40 });
          const kids = nodes.filter((m) => m.type !== 'pcb' && onBoard(b, m.position, size(m)));
          carry.current = { rail: '', board: b.id, origin: { ...n.position }, kids: new Map(kids.map((m) => [m.id, { ...m.position }])) };
          return;
        }
        if (n.type !== 'rail') return;
        const lane = lanes.find((l) => railId(l.rail) === n.id);
        if (!lane) return;
        carry.current = {
          rail: lane.rail,
          origin: { ...n.position },
          kids: new Map(lane.parts.map(({ item, position }) => [item.id, { ...(nodes.find((x) => x.id === item.id)?.position ?? position) }])),
        };
      }}
      onNodeDrag={(_, n) => {
        const c = carry.current;
        if (!c || (n.type !== 'rail' && n.type !== 'pcb')) return;
        const moved = kidsAt({ x: n.position.x - c.origin.x, y: n.position.y - c.origin.y });
        setNodes((old) => old.map((m) => (moved[m.id] ? { ...m, position: moved[m.id]! } : m)));
      }}
      onNodeDragStop={(_, n) => {
        const c = carry.current;
        if (n.type === 'pcb' && c) {
          onGroupMove({ ...kidsAt({ x: n.position.x - c.origin.x, y: n.position.y - c.origin.y }), [n.id]: n.position });
          carry.current = null;
        } else if (n.type === 'silk') onGroupMove({ [n.id]: n.position });
        else if (n.type === 'rail' && c) {
          onRailMove(c.rail, n.position, kidsAt({ x: n.position.x - c.origin.x, y: n.position.y - c.origin.y }));
          carry.current = null;
        } else if (n.type === 'part') onMove(n.id, n.position);
        else if (n.type === 'joint') onJointMove(n.id, n.position);
      }}
      onConnect={connect}
      onConnectEnd={connectEnd}
      nodesConnectable={canEdit}
      connectionMode={ConnectionMode.Loose}
      connectionLineType={ConnectionLineType.Straight}
      connectionLineStyle={{ stroke: 'var(--accent)', strokeWidth: 2.5 }}
      deleteKeyCode={null}
      connectionRadius={48}
      snapToGrid
      snapGrid={[10, 10]}
      fitView
      fitViewOptions={{ padding: { top: '70px', right: '24px', bottom: '24px', left: '24px' }, maxZoom: 1.1 }}
      minZoom={0.3}
    >
      <Background variant={BackgroundVariant.Dots} gap={20} size={1.4} />
      <Controls showInteractive={false} position="bottom-left" />
    </ReactFlow>
  );
}

/** True while the user types in a field or a dialog is open: board shortcuts stay out of the way then. */
export function typing(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null;
  if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return true;
  return !!document.querySelector('dialog[open]');
}

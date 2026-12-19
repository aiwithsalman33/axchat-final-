'use client';

/**
 * Canvas / mind-map view of a flow. Editable, in parity with the
 * list view for everything except the trigger / header / fallback
 * panels (those are list-only — they don't fit visually inside a
 * node graph and the user can switch to List for them).
 *
 * What this view does:
 *   - Renders every flow_node as a draggable tile, pan + zoom +
 *     minimap. Drag positions persist via the editor context
 *     (writing on dragStop, not every frame).
 *   - Renders edges between nodes, labeled per slot (button title,
 *     "true" / "false", list row title) so a branching flow reads
 *     as a real decision tree.
 *   - Click a node → a panel docks on the right with the same per-node
 *     form the list view uses, plus "Set as entry" / "Delete". The canvas
 *     stays usable beside it; a click on empty canvas closes it.
 *   - "+" on a connector → puts a new node between the two it joins.
 *   - Drag from a source handle on one node to a target handle on
 *     another → wires that slot's `next_node_key`. Per-slot handles
 *     for multi-outgoing types (condition, send_buttons, send_list)
 *     so the user picks which branch they're wiring.
 *   - Backspace / Delete on a selected node → removes it AND clears
 *     every inbound `next_node_key` reference (no dangling arrows).
 *   - Delete on a selected edge → clears just that slot.
 *   - "+ Add node" floating button drops a new node at the visible
 *     viewport center.
 *   - Runs dagre auto-layout once on mount for flows whose
 *     `position_x` / `position_y` are all zero (pre-canvas flows
 *     and brand-new flows) — otherwise everything would pile at
 *     the origin.
 *
 * The toggle in `flow-editor-shell.tsx` swaps this in for
 * `<FlowBuilder>` on the same page. Both views share the same
 * `BuilderState` via `useFlowEditor()` — toggling never resets
 * unsaved edits, and a drag here updates the same nodes array the
 * list view reads.
 */

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  applyNodeChanges,
  Background,
  BackgroundVariant,
  BaseEdge,
  Controls,
  EdgeLabelRenderer,
  getSmoothStepPath,
  Handle,
  MiniMap,
  Panel,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Connection,
  type Node as RfNode,
  type Edge as RfEdge,
  type EdgeProps,
  type NodeChange,
  type NodeProps,
  type OnNodeDrag,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { CircleAlert, CircleCheck, Plus, Trash2, X } from 'lucide-react';

import { useTranslations } from 'next-intl';

import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  applyEdgeConnection,
  deriveCanvasEdges,
  outgoingSlots,
  spliceNodeIntoEdge,
  type CanvasEdge,
} from '@/lib/flows/edges';
import { autoLayout, shouldAutoLayout } from '@/lib/flows/layout';
import { stepLabels } from '@/lib/flows/step-labels';
import {
  NODE_COLORS,
  NodeIconChip,
  groupNodeTypesByCategory,
  summarizeNode,
  type BuilderNode,
  type NodeType,
} from './shared';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useFlowEditor } from './flow-editor-state';
import { NodeConfigForm } from './forms/node-config-form';

// React-Flow node `data` payload — the bits our custom renderer needs.
interface NodeData extends Record<string, unknown> {
  node: BuilderNode;
  isEntry: boolean;
  /** "3", "4a"; undefined when nothing leads to this node. */
  step?: string;
  /** Worst validator finding on this node. */
  problem: 'error' | 'warning' | null;
  /** Validator's "look here" pulse — flashes the card border for
   *  ~1.6s. Drives a CSS animation, doesn't change layout. */
  isFlashed: boolean;
}

const NODE_WIDTH = 260;
/** Room between rows for a connector, its label and its "+". */
const ROW_GAP = 88;

/** Height dagre plans for; the real one depends on how the text wraps. */
function estimateHeight(node: BuilderNode): number {
  return (summarizeNode(node) ? 104 : 64) + (outgoingSlots(node).length > 1 ? 50 : 0);
}

type Translate = ReturnType<typeof useTranslations>;

/** A slot's name: the button or row title, or Yes / Else for a condition. */
function slotLabel(nodeType: NodeType, slotId: string, label: string, t: Translate) {
  if (nodeType !== 'condition') return label;
  return slotId === 'true' ? t('branchYes') : t('branchElse');
}

// ============================================================
// Custom node — one card per flow node: icon, numbered name, key, and
// whether it is ready. The slot chips at the foot are the branch ports.
// ============================================================

function FlowNodeCard({ data, selected }: NodeProps) {
  const t = useTranslations('Flows.builder');
  const { node, isEntry, isFlashed, step, problem } = data as NodeData;
  const tSummary = useTranslations('Flows.summary');
  const summary = summarizeNode(node, tSummary);
  const slots = outgoingSlots(node);
  const name = t(`nodes.${node.node_type}.label`);
  // Start nodes are entry-only; nothing ever targets them, so they
  // don't need an incoming Handle. Every other node type accepts
  // incoming edges (including terminal handoff / end — they're the
  // common targets).
  const hasTarget = node.node_type !== 'start';
  // Single-slot nodes get one source handle on the bottom edge.
  // Multi-slot nodes (condition, send_buttons, send_list) render slot
  // chips inline so each handle sits under the slot it represents.
  const isMultiSlot = slots.length > 1;
  return (
    <div
      className={cn(
        'bg-card shadow-card relative w-[260px] rounded-2xl border px-3.5 py-3 text-left transition-[box-shadow,border-color] duration-150',
        selected
          ? 'border-primary ring-primary-soft-2 ring-3'
          : 'border-border hover:border-primary/50',
        // Flash overrides hover/selected colors briefly. Tailwind's
        // built-in `animate-pulse` is too gentle; a ring with the
        // amber accent matches the list view's flash semantics.
        isFlashed && '!border-status-warning !ring-status-warning/40 ring-2'
      )}
    >
      {hasTarget && (
        <Handle
          type="target"
          position={Position.Top}
          style={{ borderColor: NODE_COLORS.solid }}
          className="!bg-card !h-2.5 !w-2.5 !border-2"
        />
      )}

      <div className="flex items-center gap-2.5">
        <NodeIconChip type={node.node_type} size={36} iconSize={18} />
        <div className="min-w-0 flex-1">
          <p className="text-foreground truncate text-2sm font-semibold">
            {step ? t('numberedStep', { step, name }) : name}
          </p>
          <p className="text-muted-foreground truncate font-mono text-2xs">
            {node.node_key}
            {isEntry && node.node_type !== 'start' ? ` · ${t('badgeEntry')}` : null}
          </p>
        </div>
        {problem ? (
          <CircleAlert
            role="img"
            aria-label={t('stepNeedsWork')}
            className={cn(
              'size-4 shrink-0',
              problem === 'error' ? 'text-status-critical-text' : 'text-status-warning'
            )}
          />
        ) : (
          <CircleCheck
            role="img"
            aria-label={t('stepReady')}
            className="text-status-good size-4 shrink-0"
          />
        )}
      </div>
      {summary && (
        <p className="text-muted-foreground mt-2 line-clamp-2 text-xs leading-relaxed">
          {summary}
        </p>
      )}

      {isMultiSlot && (
        <div className="border-border mt-3 flex flex-wrap items-center justify-center gap-2 border-t pt-3">
          {slots.map((slot) => {
            const label = slotLabel(node.node_type, slot.id, slot.label, t);
            return (
              <div
                key={slot.id}
                className="bg-primary-soft text-primary-soft-foreground relative inline-flex items-center justify-center rounded-md px-2.5 py-1 text-2xs font-medium"
              >
                <span className="max-w-[100px] truncate" title={label}>
                  {label}
                </span>
                <Handle
                  type="source"
                  id={slot.id}
                  position={Position.Bottom}
                  style={{ borderColor: NODE_COLORS.solid }}
                  className="!bg-card !bottom-[-7px] !h-2.5 !w-2.5 !border-2"
                />
              </div>
            );
          })}
        </div>
      )}

      {!isMultiSlot && slots.length === 1 && (
        <Handle
          type="source"
          id={slots[0].id}
          position={Position.Bottom}
          style={{ borderColor: NODE_COLORS.solid }}
          className="!bg-card !h-2.5 !w-2.5 !border-2"
        />
      )}
    </div>
  );
}

// ============================================================
// Custom edge — a right-angled connector with the branch it stands for
// and a "+" that puts a new node on it.
// ============================================================

interface EdgeData extends Record<string, unknown> {
  label?: string;
  tone: 'yes' | 'else' | 'plain';
  /** Several connectors meet at this target, so the label stays by its source. */
  shared: boolean;
  onInsert: (type: NodeType) => void;
}

const EDGE_TONES: Record<EdgeData['tone'], string> = {
  yes: 'border-status-good/30 bg-status-good-bg text-status-good-text',
  else: 'border-border bg-muted text-muted-foreground',
  plain: 'border-primary-soft-2 bg-card text-primary-soft-foreground',
};

function FlowEdgeLine({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  selected,
  data,
}: EdgeProps) {
  const t = useTranslations('Flows.builder');
  const { label, tone, shared, onInsert } = data as EdgeData;
  // Turn just under the source: a connector that passes other rows then runs
  // down its own column instead of behind the cards below the source.
  const goesDown = targetY - sourceY > 40;
  const turnY = goesDown ? Math.min((sourceY + targetY) / 2, sourceY + ROW_GAP / 2) : undefined;
  const [path, pathX, pathY] = getSmoothStepPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    borderRadius: 14,
    centerY: turnY,
  });
  // Where the connector turns, on the side that is this branch's alone, so
  // sibling branches don't stack their labels. A loop back up has no such
  // turn: use the path's own middle.
  const x = goesDown ? (shared ? sourceX : targetX) : pathX;
  const y = turnY ?? pathY;
  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        style={{
          stroke: selected ? 'var(--primary)' : 'color-mix(in oklab, var(--primary) 35%, var(--border))',
          strokeWidth: selected ? 2 : 1.5,
        }}
      />
      <EdgeLabelRenderer>
        <div
          className="nodrag nopan pointer-events-auto absolute flex flex-col items-center gap-1"
          style={{ transform: `translate(-50%, -50%) translate(${x}px, ${y}px)` }}
        >
          {label ? (
            <span
              title={label}
              className={cn(
                'max-w-[110px] truncate rounded-full border px-2 py-0.5 text-2xs font-semibold',
                EDGE_TONES[tone]
              )}
            >
              {label}
            </span>
          ) : null}
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={t('insertStep')}
              title={t('insertStep')}
              className="border-primary-soft-2 bg-card text-primary hover:border-primary hover:bg-primary hover:text-primary-foreground data-[popup-open]:bg-primary data-[popup-open]:text-primary-foreground flex size-5 items-center justify-center rounded-full border transition-colors"
            >
              <Plus className="size-3" />
            </DropdownMenuTrigger>
            <NodeTypeMenu types={INSERT_NODE_TYPES} onPick={onInsert} t={t} />
          </DropdownMenu>
        </div>
      </EdgeLabelRenderer>
    </>
  );
}

const EDGE_TYPES = { flow: FlowEdgeLine };
const NODE_TYPES = { flow: FlowNodeCard };

// ============================================================
// Root canvas
// ============================================================

/**
 * Outer wrapper provides the React-Flow context to the inner body,
 * so `useReactFlow()` works from anywhere in `FlowCanvasInner`
 * (notably, the pan-to-flash effect). The split is required because
 * useReactFlow() must be called inside a ReactFlowProvider.
 */
export function FlowCanvas() {
  return (
    <ReactFlowProvider>
      <FlowCanvasInner />
    </ReactFlowProvider>
  );
}

function FlowCanvasInner() {
  const t = useTranslations('Flows.builder');
  const {
    state,
    setState,
    updateNodeConfig,
    updateNodePosition,
    updateNodePositions,
    addNode,
    removeNode,
    flashKey,
    issues,
    dirty,
  } = useFlowEditor();
  const reactFlow = useReactFlow();
  const builderNodes = state.nodes;
  const entryNodeId = state.entry_node_id;

  // Side-panel state — which node's form is open. Canvas-only UI; the
  // list view's analogue is the per-card expanded set in
  // flow-builder.tsx.
  const [selectedNodeKey, setSelectedNodeKey] = useState<string | null>(null);
  const selectedNode = useMemo(
    () =>
      selectedNodeKey
        ? (builderNodes.find((n) => n.node_key === selectedNodeKey) ?? null)
        : null,
    [selectedNodeKey, builderNodes]
  );

  const canvasEdges = useMemo(() => deriveCanvasEdges(builderNodes), [builderNodes]);
  const steps = useMemo(() => stepLabels(canvasEdges, entryNodeId), [canvasEdges, entryNodeId]);

  const autoLayoutPositions = useMemo(() => {
    return shouldAutoLayout(builderNodes)
      ? autoLayout(
          builderNodes.map((n) => ({
            id: n.node_key,
            width: NODE_WIDTH,
            height: estimateHeight(n),
          })),
          canvasEdges.map((e) => ({ source: e.source, target: e.target })),
          { direction: 'TB', rankSep: ROW_GAP }
        )
      : null;
  }, [builderNodes, canvasEdges]);

  // If dagre had to place an all-zero flow, persist the generated
  // positions into editor state once. Otherwise the next drag would
  // save only the dragged node and every other node would fall back
  // to (0,0), which feels like nodes teleporting around the canvas.
  const persistedAutoLayoutRef = useRef(false);
  useEffect(() => {
    if (!autoLayoutPositions || persistedAutoLayoutRef.current) return;
    persistedAutoLayoutRef.current = true;
    updateNodePositions(
      Object.fromEntries(
        [...autoLayoutPositions].map(([key, pos]) => [key, pos])
      )
    );
  }, [autoLayoutPositions, updateNodePositions]);

  const derivedRfNodes = useMemo(() => {
    const nodes: RfNode<NodeData>[] = builderNodes.map((n) => {
      const fallback = autoLayoutPositions?.get(n.node_key);
      const own = issues.filter((i) => i.node_key === n.node_key);
      return {
        id: n.node_key,
        type: 'flow',
        position: {
          x: fallback?.x ?? n.position_x ?? 0,
          y: fallback?.y ?? n.position_y ?? 0,
        },
        data: {
          node: n,
          isEntry: n.node_key === entryNodeId,
          step: steps.get(n.node_key),
          problem: own.some((i) => i.severity === 'error') ? 'error' : own.length > 0 ? 'warning' : null,
          isFlashed: n.node_key === flashKey,
        },
      };
    });

    return nodes;
  }, [builderNodes, entryNodeId, flashKey, autoLayoutPositions, steps, issues]);

  const [rfNodes, setRfNodes] = useState<RfNode<NodeData>[]>(derivedRfNodes);

  // Take over the editor's nodes whenever they change (during render, so
  // there is no extra pass with stale cards). React-Flow's own selection is
  // carried across: the nodes are rebuilt on every keystroke in the panel,
  // and the selected card must stay outlined.
  const [shownNodes, setShownNodes] = useState(derivedRfNodes);
  if (shownNodes !== derivedRfNodes) {
    setShownNodes(derivedRfNodes);
    const selected = new Set(rfNodes.filter((n) => n.selected).map((n) => n.id));
    setRfNodes(derivedRfNodes.map((n) => (selected.has(n.id) ? { ...n, selected: true } : n)));
  }

  // "+" on a connector: add the node, then wire it in and make room.
  const handleInsert = useCallback(
    (edge: CanvasEdge, type: NodeType) => {
      const key = addNode(type);
      setState((s) => {
        const added = s.nodes.find((n) => n.node_key === key);
        const gap = ROW_GAP + (added ? estimateHeight(added) : 100);
        return { ...s, nodes: spliceNodeIntoEdge(s.nodes, edge, key, gap) };
      });
      setSelectedNodeKey(key);
    },
    [addNode, setState]
  );

  const rfEdges = useMemo(() => {
    const inbound = new Map<string, number>();
    for (const e of canvasEdges) inbound.set(e.target, (inbound.get(e.target) ?? 0) + 1);
    // Each sourceHandle matches a Handle id on the card (scheme in
    // edges.ts), so the connector leaves from the right branch.
    return canvasEdges.map((e): RfEdge<EdgeData> => {
      const isYes = e.sourceHandle === 'true';
      const isElse = e.sourceHandle === 'false';
      return {
        id: e.id,
        type: 'flow',
        source: e.source,
        target: e.target,
        sourceHandle: e.sourceHandle,
        data: {
          label: isYes ? t('branchYes') : isElse ? t('branchElse') : e.label,
          tone: isYes ? 'yes' : isElse ? 'else' : 'plain',
          shared: (inbound.get(e.target) ?? 0) > 1,
          onInsert: (type) => handleInsert(e, type),
        },
      };
    });
  }, [canvasEdges, handleInsert, t]);

  const handleNodesChange = useCallback(
    (changes: NodeChange<RfNode<NodeData>>[]) => {
      setRfNodes((nodes) => applyNodeChanges(changes, nodes));
    },
    []
  );

  // Drag-to-position: React-Flow tracks the visual drag internally and
  // fires this once on release. We write the final coordinate back to
  // the editor context (which flips `dirty`); save then ships the new
  // positions in the existing PUT /api/flows/[id] body (the route
  // already destructures position_x / position_y per migration 010).
  // Writing only on dragStop (not on every position-change tick during
  // the drag) keeps state updates cheap on long drags.
  const handleNodeDragStop = useCallback<OnNodeDrag<RfNode<NodeData>>>(
    (_event, node) => {
      updateNodePosition(node.id, node.position.x, node.position.y);
    },
    [updateNodePosition]
  );

  // Pan to the flashed node when the validator panel requests one.
  // Animate over 400ms; landing zoom is whatever the user already has
  // (don't force a zoom reset — that would be jarring mid-edit).
  useEffect(() => {
    if (!flashKey) return;
    const node = builderNodes.find((n) => n.node_key === flashKey);
    if (!node) return;
    const x = (node.position_x ?? 0) + NODE_WIDTH / 2;
    const y = (node.position_y ?? 0) + estimateHeight(node) / 2;
    reactFlow.setCenter(x, y, {
      zoom: reactFlow.getZoom(),
      duration: 400,
    });
  }, [flashKey, builderNodes, reactFlow]);

  const handleNodeClick = useCallback(
    (_event: React.MouseEvent, node: RfNode<NodeData>) => {
      setSelectedNodeKey(node.id);
    },
    []
  );

  // The panel takes room from the canvas (or covers it on a narrow
  // window). If the selected card ended up out of view, pan to it.
  const canvasRef = useRef<HTMLDivElement>(null);
  const selectedNodeRef = useRef(selectedNode);
  useEffect(() => {
    selectedNodeRef.current = selectedNode;
  });
  useEffect(() => {
    if (!selectedNodeKey) return;
    const frame = requestAnimationFrame(() => {
      const node = selectedNodeRef.current;
      const canvas = canvasRef.current?.getBoundingClientRect();
      const panel = document.getElementById(PANEL_ID)?.getBoundingClientRect();
      if (!node || !canvas) return;
      const right = Math.min(canvas.right, panel?.left ?? canvas.right);
      const height = estimateHeight(node);
      const x = node.position_x ?? 0;
      const y = node.position_y ?? 0;
      const from = reactFlow.flowToScreenPosition({ x, y });
      const to = reactFlow.flowToScreenPosition({ x: x + NODE_WIDTH, y: y + height });
      const visible = from.x >= canvas.left && to.x <= right && from.y >= canvas.top && to.y <= canvas.bottom;
      if (visible) return;
      const zoom = reactFlow.getZoom();
      const covered = (canvas.right - right) / 2 / zoom;
      reactFlow.setCenter(x + NODE_WIDTH / 2 + covered, y + height / 2, { zoom, duration: 300 });
    });
    return () => cancelAnimationFrame(frame);
  }, [selectedNodeKey, reactFlow]);

  // Drag-to-connect: React-Flow fires onConnect when the user drops a
  // handle drag onto a target handle. We look up the source node,
  // compute the right config patch via applyEdgeConnection (matches
  // the same slot scheme as deriveCanvasEdges), and dispatch via
  // updateNodeConfig. The resulting state change re-derives edges on
  // the next render — no need to maintain a separate edge list.
  const handleConnect = useCallback(
    (connection: Connection) => {
      if (
        !connection.source ||
        !connection.target ||
        !connection.sourceHandle
      ) {
        return;
      }
      const sourceNode = builderNodes.find(
        (n) => n.node_key === connection.source
      );
      if (!sourceNode) return;
      // Self-loops are a footgun (a button whose target is its own
      // node = infinite reprompt). Reject silently — the user can
      // still wire one via the per-node dropdown if they really want.
      if (connection.source === connection.target) return;
      const patch = applyEdgeConnection(
        sourceNode,
        connection.sourceHandle,
        connection.target
      );
      if (patch) updateNodeConfig(connection.source, patch);
    },
    [builderNodes, updateNodeConfig]
  );

  // Keyboard delete (Backspace / Delete) + drag-to-trash. React-Flow
  // fires this with the set of deleted-node objects; we route each
  // through the editor context's removeNode (which now also unlinks
  // inbound references so no dangling arrows survive). Closing the
  // side panel on delete keeps the UI honest if the user deleted the
  // node currently being edited.
  const handleNodesDelete = useCallback(
    (deleted: RfNode<NodeData>[]) => {
      for (const n of deleted) {
        removeNode(n.id);
        if (selectedNodeKey === n.id) setSelectedNodeKey(null);
      }
    },
    [removeNode, selectedNodeKey]
  );

  // Edge delete: clear the source node's slot rather than removing
  // anything. Edges are derived from configs, so the only way to
  // "delete" one is to null out its underlying next_node_key.
  const handleEdgesDelete = useCallback(
    (deleted: RfEdge[]) => {
      for (const e of deleted) {
        if (!e.sourceHandle) continue;
        const sourceNode = builderNodes.find((n) => n.node_key === e.source);
        if (!sourceNode) continue;
        const patch = applyEdgeConnection(sourceNode, e.sourceHandle, '');
        if (patch) updateNodeConfig(e.source, patch);
      }
    },
    [builderNodes, updateNodeConfig]
  );

  // Wrapped mutators that target the currently-selected node — pass to
  // the form so each keystroke goes through the editor context (which
  // flips `dirty` and feeds the validator).
  const onSelectedUpdateConfig = useCallback(
    (patch: Record<string, unknown>) => {
      if (selectedNodeKey) updateNodeConfig(selectedNodeKey, patch);
    },
    [selectedNodeKey, updateNodeConfig]
  );

  const handleDeleteSelected = useCallback(() => {
    if (!selectedNodeKey) return;
    removeNode(selectedNodeKey);
    setSelectedNodeKey(null);
  }, [selectedNodeKey, removeNode]);

  const handleSetEntry = useCallback(() => {
    if (!selectedNodeKey) return;
    setState((s) => ({ ...s, entry_node_id: selectedNodeKey }));
  }, [selectedNodeKey, setState]);

  if (rfNodes.length === 0) {
    return (
      <div className="text-muted-foreground flex h-full flex-col items-center justify-center gap-3 text-sm">
        <p>{t('noNodesYet')}</p>
        <CanvasAddNodeButton t={t} />
      </div>
    );
  }

  return (
    <div
      className="relative flex h-full w-full"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !e.defaultPrevented) setSelectedNodeKey(null);
      }}
    >
      <div ref={canvasRef} className="h-full min-w-0 flex-1 overflow-hidden">
        <ReactFlow
          nodes={rfNodes}
          edges={rfEdges}
          nodeTypes={NODE_TYPES}
          edgeTypes={EDGE_TYPES}
          fitView
          fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
          proOptions={{ hideAttribution: true }}
          onNodesChange={handleNodesChange}
          onNodeDragStop={handleNodeDragStop}
          onNodeClick={handleNodeClick}
          onPaneClick={() => setSelectedNodeKey(null)}
          onConnect={handleConnect}
          onNodesDelete={handleNodesDelete}
          onEdgesDelete={handleEdgesDelete}
          // Default is "Backspace" only — accept both so Mac users
          // hitting Delete (Fn+Backspace) get the same behavior.
          deleteKeyCode={['Backspace', 'Delete']}
          nodesConnectable={true}
          edgesFocusable={true}
          elementsSelectable={true}
          // Lower default min/max zoom than the lib's defaults; the
          // tiles already truncate their summary at a reasonable
          // size, so we don't need to zoom past 1.5x.
          minZoom={0.2}
          maxZoom={1.5}
        >
          {/* Dot grid, Activepieces-style crisp canvas backdrop. */}
          <Background
            variant={BackgroundVariant.Dots}
            gap={18}
            size={1.25}
            color="color-mix(in oklab, var(--primary) 18%, var(--border))"
          />
          <Controls
            className="!border-border !bg-card [&_button]:!border-border [&_button]:!bg-card [&_button:hover]:!bg-primary-soft [&_button_svg]:!fill-foreground !shadow-pop !overflow-hidden !rounded-xl !border"
            showInteractive={false}
          />
          {/* Gives its corner up while the settings panel narrows the canvas. */}
          {selectedNode ? null : (
            <MiniMap
              pannable
              zoomable
              style={{ width: 150, height: 100 }}
              nodeColor="color-mix(in oklab, var(--primary) 45%, var(--card))"
              nodeStrokeWidth={0}
              nodeBorderRadius={3}
              maskColor="color-mix(in oklch, var(--background) 72%, transparent)"
              className="!border-border !bg-card !shadow-pop !rounded-xl !border"
            />
          )}
          <Panel position="top-left" className="!top-4 !left-4">
            <CanvasAddNodeButton t={t} />
          </Panel>
        </ReactFlow>
      </div>

      {selectedNode ? (
        <NodePanel
          node={selectedNode}
          step={steps.get(selectedNode.node_key)}
          isEntry={selectedNode.node_key === entryNodeId}
          allNodes={builderNodes}
          dirty={dirty}
          onClose={() => setSelectedNodeKey(null)}
          onUpdateConfig={onSelectedUpdateConfig}
          onDelete={handleDeleteSelected}
          onSetEntry={handleSetEntry}
          t={t}
        />
      ) : null}
    </div>
  );
}

// ============================================================
// Settings panel — docked beside the canvas while a node is selected.
// Mounts the shared NodeConfigForm dispatcher so edits made here behave
// identically to the list view's per-card editor. `nokey` keeps
// React-Flow's Delete / Backspace from removing the node while the
// panel has focus.
// ============================================================

const PANEL_ID = 'flow-node-panel';

function NodePanel({
  node,
  step,
  isEntry,
  allNodes,
  dirty,
  onClose,
  onUpdateConfig,
  onDelete,
  onSetEntry,
  t,
}: {
  node: BuilderNode;
  step?: string;
  isEntry: boolean;
  allNodes: BuilderNode[];
  dirty: boolean;
  onClose: () => void;
  onUpdateConfig: (patch: Record<string, unknown>) => void;
  onDelete: () => void;
  onSetEntry: () => void;
  t: Translate;
}) {
  const name = t(`nodes.${node.node_type}.label`);
  return (
    <aside
      id={PANEL_ID}
      aria-label={name}
      className="nokey border-border bg-card shadow-pop absolute inset-y-0 right-0 z-10 flex w-[340px] max-w-full flex-col border-l lg:static lg:shrink-0 lg:shadow-none xl:w-[360px]"
    >
      <header className="border-border flex items-start gap-3 border-b px-4 py-3.5">
        <NodeIconChip type={node.node_type} size={36} iconSize={18} />
        <div className="min-w-0 flex-1">
          {step ? (
            <p className="text-primary text-2xs font-semibold tracking-wider uppercase">
              {t('stepLabel', { step })}
            </p>
          ) : null}
          <h3 className="text-foreground truncate text-sm font-semibold">{name}</h3>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <code className="bg-muted text-muted-foreground max-w-full truncate rounded-sm px-1.5 py-0.5 font-mono text-2xs">
              {node.node_key}
            </code>
            {isEntry && (
              <span className="bg-primary-soft text-primary-soft-foreground rounded-sm px-1.5 py-0.5 text-2xs font-semibold">
                {t('badgeEntry')}
              </span>
            )}
          </div>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose} aria-label={t('closePanel')}>
          <X className="size-4" />
        </Button>
      </header>

      <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-4 py-4">
        <p className="text-muted-foreground text-xs">{t(`nodes.${node.node_type}.blurb`)}</p>
        <NodeConfigForm
          key={node.node_key}
          node={node}
          allNodes={allNodes}
          showAdvanced={false}
          onUpdateConfig={onUpdateConfig}
        />
      </div>

      <footer className="border-border space-y-2 border-t px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          {!isEntry ? (
            <Button variant="outline" size="sm" onClick={onSetEntry}>
              {t('setAsEntry')}
            </Button>
          ) : (
            <span />
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={onDelete}
            className="text-status-critical-text hover:bg-status-critical-bg hover:text-status-critical-text"
          >
            <Trash2 className="size-4" />
            {t('deleteNode')}
          </Button>
        </div>
        <p
          role="status"
          className={cn(
            'flex items-center gap-1.5 text-xs font-medium',
            dirty ? 'text-muted-foreground' : 'text-status-good-text'
          )}
        >
          {dirty ? null : <CircleCheck className="size-3.5" aria-hidden />}
          {dirty ? t('unsaved') : t('saved')}
        </p>
      </footer>
    </aside>
  );
}

// ============================================================
// Floating add-node button — bottom-right of the canvas. Mirrors
// the list view's AddNodeButton (same dropdown menu, same NodeType
// list, same icons via NODE_META) but drops the new node into the
// center of the visible viewport rather than appending to a list.
// ============================================================

const ADD_NODE_TYPES: NodeType[] = [
  'start',
  'send_buttons',
  'send_list',
  'send_message',
  'send_media',
  'collect_input',
  'condition',
  'set_tag',
  'handoff',
  'end',
];

/** Types that can sit between two nodes: something leads in and leads on. */
const INSERT_NODE_TYPES = ADD_NODE_TYPES.filter((type) => type !== 'start' && type !== 'handoff' && type !== 'end');

function CanvasAddNodeButton({ t }: { t: ReturnType<typeof useTranslations> }) {
  const reactFlow = useReactFlow();
  const { addNode, updateNodePosition } = useFlowEditor();

  const handleAdd = (type: NodeType) => {
    const key = addNode(type);
    // Place the new node at the visible canvas center. The Panel's
    // own DOM lives inside ReactFlow so we can climb up to find the
    // .react-flow root and read its bounding rect. If we can't find
    // it (test envs, etc.), addNode's default (0, 0) is the fallback
    // and the user can drag the node into view.
    const root = document.querySelector('.react-flow') as HTMLElement | null;
    if (!root) return;
    const rect = root.getBoundingClientRect();
    const center = reactFlow.screenToFlowPosition({
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    });
    // Offset so the card sits visually centered rather than top-left at
    // the viewport center.
    updateNodePosition(
      key,
      center.x - NODE_WIDTH / 2,
      center.y - 50
    );
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="bg-primary text-primary-foreground hover:bg-primary-hover inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-2sm font-medium transition-colors"
        aria-label={t('addNode')}
      >
        <Plus className="size-4" />
        {t('addNode')}
      </DropdownMenuTrigger>
      <NodeTypeMenu types={ADD_NODE_TYPES} onPick={handleAdd} t={t} />
    </DropdownMenu>
  );
}

/** Node types by category: the menu behind "Add node" and every "+". */
function NodeTypeMenu({
  types,
  onPick,
  t,
}: {
  types: NodeType[];
  onPick: (type: NodeType) => void;
  t: Translate;
}) {
  return (
    <DropdownMenuContent
      align="start"
      className="w-[268px] p-1.5"
    >
      {groupNodeTypesByCategory(types).map((group, i) => (
        // DropdownMenuGroup (base-ui Menu.Group) is REQUIRED: the
        // DropdownMenuLabel below is base-ui's Menu.GroupLabel, which
        // throws at render without a Menu.Group ancestor. A plain <div>
        // here crashed the page when this menu opened (issue #336).
        <Fragment key={group.id}>
          {i > 0 && <DropdownMenuSeparator />}
          <DropdownMenuGroup>
            <DropdownMenuLabel className="text-muted-foreground px-2 py-1.5 text-xs font-semibold">
              {t(`categories.${group.id}`)}
            </DropdownMenuLabel>
            {group.types.map((t_type) => {
              return (
                <DropdownMenuItem
                  key={t_type}
                  onClick={() => onPick(t_type)}
                  className="gap-3 py-2"
                >
                  <NodeIconChip
                    type={t_type}
                    size={28}
                    iconSize={16}
                    className="rounded-md"
                  />
                  <span className="flex flex-col">
                    <span className="text-popover-foreground text-2sm font-semibold">
                      {t(`nodes.${t_type}.label`)}
                    </span>
                    <span className="text-muted-foreground text-xs">
                      {t(`nodes.${t_type}.blurb`)}
                    </span>
                  </span>
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuGroup>
        </Fragment>
      ))}
    </DropdownMenuContent>
  );
}

'use client';

/**
 * Canvas / mind-map view of a flow. Editable, in parity with the
 * list view for everything except the trigger / header / fallback
 * panels (those are list-only — they don't fit visually inside a
 * node graph and the user can switch to List for them).
 *
 * What this view does:
 *   - Renders every flow_node as a draggable tile, with pan and zoom. Drag positions persist via the editor context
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
  EdgeLabelRenderer,
  getSmoothStepPath,
  Handle,
  Panel,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useInternalNode,
  useReactFlow,
  useViewport,
  type Connection,
  type Node as RfNode,
  type Edge as RfEdge,
  type EdgeProps,
  type NodeChange,
  type NodeProps,
  type OnNodeDrag,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Plus } from 'lucide-react';

import { useTranslations } from 'next-intl';

import {
  BRANCH_PILL,
  BRANCH_TONES,
  INSERT_BUTTON,
  StepCardBody,
  stepCardClass,
} from '@/components/editor/step-card';
import { ZoomBar } from '@/components/editor/zoom-bar';
import { cn } from '@/lib/utils';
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
import { NodePanel, PANEL_ID } from './node-panel';

// React-Flow node `data` payload — the bits our custom renderer needs.
interface NodeData extends Record<string, unknown> {
  node: BuilderNode;
  title: string;
  isEntry: boolean;
  /** Branches nothing is connected to yet; the wired ones are named on their connector. */
  openSlots: string[];
  /** "3", "4a"; undefined when nothing leads to this node. */
  step?: string;
  /** Worst validator finding on this node. */
  problem: 'error' | 'warning' | null;
  /** Validator's "look here" pulse — flashes the card border for
   *  ~1.6s. Drives a CSS animation, doesn't change layout. */
  isFlashed: boolean;
}

const NODE_WIDTH = 284;
/** Room between rows for a connector, its label and its "+". */
const ROW_GAP = 78;

const NODE_HEIGHT = 68;
/** A flow too tall for this opens from its first step instead of shrinking. */
const MIN_OPEN_ZOOM = 0.9;

type Translate = ReturnType<typeof useTranslations>;

/** "Keyword trigger" for the start step, the step type's name for the rest. */
function nodeTitle(node: BuilderNode, triggerType: string, t: Translate): string {
  if (node.node_type !== 'start') return t(`nodes.${node.node_type}.label`);
  return t(
    triggerType === 'keyword' ? 'startKeyword' : triggerType === 'manual' ? 'startManual' : 'startFirstMessage'
  );
}

/** A slot's name: the button or row title, or Yes / Else for a condition. */
function slotLabel(nodeType: NodeType, slotId: string, label: string, t: Translate) {
  if (nodeType !== 'condition') return label;
  return slotId === 'true' ? t('branchYes') : t('branchElse');
}

// ============================================================
// Custom node — one card per step: icon, numbered name, key, and whether it
// is ready. A step with branches has one port per branch along its foot.
// ============================================================

const HANDLE_CLASS = '!bg-card !size-3 !border-2 opacity-0 transition-opacity group-hover/step:opacity-100';

function FlowNodeCard({ data, selected }: NodeProps) {
  const t = useTranslations('Flows.builder');
  const tSummary = useTranslations('Flows.summary');
  const { node, title, isEntry, openSlots, isFlashed, step, problem } = data as NodeData;
  const slots = outgoingSlots(node);
  return (
    <div
      title={summarizeNode(node, tSummary) ?? undefined}
      className={cn(
        'group/step',
        stepCardClass(selected),
        isFlashed && '!border-status-warning !ring-status-warning/40 ring-2'
      )}
    >
      {/* Nothing leads to a start step; every other one can be a target. */}
      {node.node_type !== 'start' && (
        <Handle
          type="target"
          position={Position.Top}
          style={{ borderColor: NODE_COLORS.solid }}
          className={HANDLE_CLASS}
        />
      )}
      <StepCardBody
        icon={<NodeIconChip type={node.node_type} size={38} iconSize={19} />}
        title={step ? t('numberedStep', { step, name: title }) : title}
        code={isEntry && node.node_type !== 'start' ? `${node.node_key} · ${t('badgeEntry')}` : node.node_key}
        problem={problem}
      />

      {slots.map((slot, i) => {
        const left = `${((i + 1) / (slots.length + 1)) * 100}%`;
        const open = slots.length > 1 && openSlots.includes(slot.id);
        const label = slotLabel(node.node_type, slot.id, slot.label, t);
        return (
          <Fragment key={slot.id}>
            <Handle
              type="source"
              id={slot.id}
              position={Position.Bottom}
              title={slots.length > 1 ? label : undefined}
              style={{ borderColor: NODE_COLORS.solid, left }}
              className={cn(HANDLE_CLASS, (selected || open) && 'opacity-100')}
            />
            {open ? (
              <span
                aria-hidden
                style={{ left }}
                className="bg-card border-border text-muted-foreground pointer-events-none absolute top-full mt-2.5 max-w-20 -translate-x-1/2 truncate rounded-full border px-2 py-0.5 text-2xs font-medium"
              >
                {label}
              </span>
            ) : null}
          </Fragment>
        );
      })}
    </div>
  );
}

// ============================================================
// Custom edge — a right-angled connector with the branch it stands for
// and a "+" that puts a new node on it.
// ============================================================

interface EdgeData extends Record<string, unknown> {
  label?: string;
  tone: keyof typeof BRANCH_TONES;
  /** Several connectors meet at this target, so the label stays by its source. */
  shared: boolean;
  /** Every branch of the source has its own target, so they can leave from one point. */
  fromCenter: boolean;
  onInsert: (type: NodeType) => void;
}

function FlowEdgeLine({
  id,
  source,
  sourceX: handleX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  selected,
  data,
}: EdgeProps) {
  const t = useTranslations('Flows.builder');
  const { label, tone, shared, fromCenter, onInsert } = data as EdgeData;
  const sourceNode = useInternalNode(source);
  const sourceX =
    fromCenter && sourceNode ? sourceNode.internals.positionAbsolute.x + NODE_WIDTH / 2 : handleX;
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
  // A branch with its own target carries its pill just above that card.
  const y = goesDown && label && !shared ? targetY - 22 : (turnY ?? pathY);
  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        style={{
          stroke: selected ? 'var(--primary)' : 'color-mix(in oklab, var(--muted-foreground) 55%, var(--border))',
          strokeWidth: selected ? 2 : 1.5,
        }}
      />
      <EdgeLabelRenderer>
        <div
          className="group/edge nodrag nopan pointer-events-auto absolute flex items-center justify-center"
          style={{ transform: `translate(-50%, -50%) translate(${x}px, ${y}px)` }}
        >
          {label ? (
            <span
              title={label}
              className={cn(BRANCH_PILL, BRANCH_TONES[tone])}
            >
              {label}
            </span>
          ) : null}
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={t('insertStep')}
              title={t('insertStep')}
              className={cn(
                INSERT_BUTTON,
                // Beside the pill, and out of the way until you point at it.
                label &&
                  'absolute left-full ml-1 opacity-0 group-hover/edge:opacity-100 focus-visible:opacity-100 data-[popup-open]:opacity-100 [@media(hover:none)]:opacity-100'
              )}
            >
              <Plus className="size-3.5" />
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

interface FlowCanvasProps {
  /** The test chat has the panel's place. */
  panelHidden?: boolean;
  /** A step was picked or added, so its settings should show. */
  onSelect?: () => void;
}

/**
 * Outer wrapper provides the React-Flow context to the inner body,
 * so `useReactFlow()` works from anywhere in `FlowCanvasInner`
 * (notably, the pan-to-flash effect). The split is required because
 * useReactFlow() must be called inside a ReactFlowProvider.
 */
export function FlowCanvas(props: FlowCanvasProps) {
  return (
    <ReactFlowProvider>
      <FlowCanvasInner {...props} />
    </ReactFlowProvider>
  );
}

function FlowCanvasInner({ panelHidden = false, onSelect }: FlowCanvasProps) {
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
  } = useFlowEditor();
  const reactFlow = useReactFlow();
  const builderNodes = state.nodes;
  const entryNodeId = state.entry_node_id;
  const triggerType = state.trigger_type;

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
            height: NODE_HEIGHT,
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
    const wired = new Set(canvasEdges.map((e) => `${e.source}:${e.sourceHandle}`));
    const nodes: RfNode<NodeData>[] = builderNodes.map((n) => {
      const fallback = autoLayoutPositions?.get(n.node_key);
      const own = issues.filter(
        (i) => i.node_key === n.node_key || (n.node_type === 'start' && i.scope === 'trigger')
      );
      return {
        id: n.node_key,
        type: 'flow',
        position: {
          x: fallback?.x ?? n.position_x ?? 0,
          y: fallback?.y ?? n.position_y ?? 0,
        },
        data: {
          node: n,
          title: nodeTitle(n, triggerType, t),
          openSlots: outgoingSlots(n)
            .filter((slot) => !wired.has(`${n.node_key}:${slot.id}`))
            .map((slot) => slot.id),
          isEntry: n.node_key === entryNodeId,
          step: steps.get(n.node_key),
          problem: own.some((i) => i.severity === 'error') ? 'error' : own.length > 0 ? 'warning' : null,
          isFlashed: n.node_key === flashKey,
        },
      };
    });

    return nodes;
  }, [builderNodes, canvasEdges, entryNodeId, flashKey, autoLayoutPositions, steps, issues, triggerType, t]);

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
        return { ...s, nodes: spliceNodeIntoEdge(s.nodes, edge, key, ROW_GAP + NODE_HEIGHT) };
      });
      setSelectedNodeKey(key);
      onSelect?.();
    },
    [addNode, setState, onSelect]
  );

  const rfEdges = useMemo(() => {
    const inbound = new Map<string, number>();
    for (const e of canvasEdges) inbound.set(e.target, (inbound.get(e.target) ?? 0) + 1);
    // Sources with a branch into a shared target keep a port per branch.
    const split = new Set(canvasEdges.filter((e) => (inbound.get(e.target) ?? 0) > 1).map((e) => e.source));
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
          fromCenter: !split.has(e.source),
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
    const y = (node.position_y ?? 0) + NODE_HEIGHT / 2;
    reactFlow.setCenter(x, y, {
      zoom: reactFlow.getZoom(),
      duration: 400,
    });
  }, [flashKey, builderNodes, reactFlow]);

  const handleNodeClick = useCallback(
    (_event: React.MouseEvent, node: RfNode<NodeData>) => {
      setSelectedNodeKey(node.id);
      onSelect?.();
    },
    [onSelect]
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
      const height = NODE_HEIGHT;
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

  // Open at a readable size: everything when it fits, else from the top.
  const handleInit = useCallback(() => {
    void reactFlow.fitView({ padding: 0.12, maxZoom: 1 }).then(() => {
      const canvas = canvasRef.current?.getBoundingClientRect();
      const nodes = reactFlow.getNodes();
      const top = nodes.find((n) => n.id === entryNodeId) ?? nodes[0];
      if (!canvas || !top || reactFlow.getZoom() >= MIN_OPEN_ZOOM) return;
      void reactFlow.setViewport({
        x: canvas.width / 2 - (top.position.x + NODE_WIDTH / 2) * MIN_OPEN_ZOOM,
        y: 56 - top.position.y * MIN_OPEN_ZOOM,
        zoom: MIN_OPEN_ZOOM,
      });
    });
  }, [reactFlow, entryNodeId]);

  if (rfNodes.length === 0) {
    return (
      <div className="text-muted-foreground flex h-full min-w-0 flex-1 flex-col items-center justify-center gap-3 text-sm">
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
          onInit={handleInit}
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
            gap={22}
            size={1.75}
            color="color-mix(in oklab, var(--primary) 18%, var(--border))"
          />
          <Panel position="bottom-left" className="!bottom-5 !left-5">
            <CanvasZoomBar />
          </Panel>
          <Panel position="top-left" className="!top-5 !left-5">
            <CanvasAddNodeButton t={t} />
          </Panel>
        </ReactFlow>
      </div>

      {selectedNode && !panelHidden ? (
        <NodePanel
          key={selectedNode.node_key}
          node={selectedNode}
          title={nodeTitle(selectedNode, triggerType, t)}
          step={steps.get(selectedNode.node_key)}
          onClose={() => setSelectedNodeKey(null)}
        />
      ) : null}
    </div>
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
        className="border-border bg-card text-foreground hover:border-primary/50 hover:bg-primary-soft shadow-card inline-flex h-10 items-center gap-1.5 rounded-lg border px-3.5 text-2sm font-medium transition-colors"
        aria-label={t('addNode')}
      >
        <Plus className="size-4" />
        {t('addNode')}
      </DropdownMenuTrigger>
      <NodeTypeMenu types={ADD_NODE_TYPES} onPick={handleAdd} t={t} />
    </DropdownMenu>
  );
}

function CanvasZoomBar() {
  const reactFlow = useReactFlow();
  const { zoom } = useViewport();
  return (
    <ZoomBar
      zoom={zoom}
      onZoomIn={() => void reactFlow.zoomIn()}
      onZoomOut={() => void reactFlow.zoomOut()}
      onFit={() => void reactFlow.fitView({ padding: 0.12, maxZoom: 1, duration: 200 })}
    />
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

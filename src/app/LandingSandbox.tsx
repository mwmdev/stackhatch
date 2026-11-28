"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent as ReactMouseEvent,
} from "react";
import Link from "next/link";
import ReactFlow, {
  Background,
  BackgroundVariant,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  type Connection,
  type Edge,
  type Node,
  type NodeChange,
  type ReactFlowInstance,
} from "reactflow";
import "reactflow/dist/style.css";
import {
  LayoutGrid,
  Maximize2,
  MessageSquare,
  RotateCcw,
  Send,
  Sparkles,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import AddNodeDropdown from "@/components/canvas/AddNodeDropdown";
import ConnectionTypeSelector from "@/components/canvas/ConnectionTypeSelector";
import EdgeLegend from "@/components/canvas/EdgeLegend";
import {
  DEFAULT_EDITOR_DISPLAY_SETTINGS,
  EditorDisplaySettingsProvider,
} from "@/components/canvas/EditorDisplaySettings";
import NodeDetailPanel from "@/components/canvas/NodeDetailPanel";
import StackEdgeComponent, { type StackEdgeData } from "@/components/canvas/StackEdge";
import StackNodeComponent, { type StackNodeData } from "@/components/canvas/StackNode";
import { MapLayoutContext } from "@/components/canvas/use-map-layout";
import IconControl from "@/components/ui/IconControl";
import { applyMapLayout, MAP_LAYOUT_LABELS, nextMapLayout } from "@/lib/layout";
import { applyNonOverlappingNodeChanges, findNearestOpenPosition } from "@/lib/node-collision";
import { DEFAULT_NOTE_COLOR, getCategoryConfig, getSubtypeConfig } from "@/lib/node-config";
import { useHydrated } from "@/lib/use-hydrated";
import {
  fromReactFlowEdges,
  fromReactFlowNodes,
  toReactFlowEdges,
  toReactFlowNodes,
} from "@/types/canvas";
import type {
  AlternativeNode,
  ConnectionSides,
  ConnectionType,
  MapLayout,
  NodeCategory,
  NodeSubtype,
  StackNode,
} from "@/types/stack";
import {
  answerSandboxQuestion,
  getMockAlternativesForNode,
  SANDBOX_INITIAL_EDGES,
  SANDBOX_INITIAL_NODES,
  SANDBOX_INITIAL_POSITIONS,
  SANDBOX_STARTER_QUESTIONS,
} from "./landing-sandbox-data";
import styles from "./landing.module.css";

const nodeTypes = { stackNode: StackNodeComponent };
const edgeTypes = { stackEdge: StackEdgeComponent };

type SandboxConnectionPopover =
  | {
      mode: "create";
      sourceId: string;
      targetId: string;
      sides: ConnectionSides;
      position: { x: number; y: number };
    }
  | {
      mode: "edit";
      edgeId: string;
      selectedType: ConnectionType;
      position: { x: number; y: number };
    };

interface SandboxMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
}

function buildInitialFlowState() {
  const initialNodes = SANDBOX_INITIAL_NODES.map((n) => ({
    ...n,
    ...(n.evidence ? { evidence: [...n.evidence] } : {}),
  }));
  const initialEdges = SANDBOX_INITIAL_EDGES.map((e) => ({ ...e }));
  const positions = new Map(
    Object.entries(SANDBOX_INITIAL_POSITIONS).map(([id, pos]) => [id, { ...pos }])
  );
  return {
    nodes: toReactFlowNodes(initialNodes, positions),
    edges: toReactFlowEdges(initialEdges),
  };
}

function defaultEdgeLabel(type: ConnectionType): string {
  switch (type) {
    case "http":
      return "HTTP request";
    case "websocket":
      return "Live stream";
    case "grpc":
      return "RPC call";
    case "tcp":
      return "TCP query";
    case "pub-sub":
      return "Publish event";
    case "file-io":
      return "Read/write file";
  }
}

function LandingSandboxEngine() {
  const initial = useMemo(() => buildInitialFlowState(), []);
  const [nodes, setNodes] = useNodesState<StackNodeData>(initial.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<StackEdgeData>(initial.edges);
  const [layout, setLayout] = useState<MapLayout>("tiers");
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [panelTab, setPanelTab] = useState<"inspect" | "ask">("inspect");
  const [connectionPopover, setConnectionPopover] = useState<SandboxConnectionPopover | null>(null);
  const [alternativesByNode, setAlternativesByNode] = useState<Record<string, AlternativeNode[]>>(
    () => {
      const seed: Record<string, AlternativeNode[]> = {};
      for (const node of SANDBOX_INITIAL_NODES) {
        seed[node.id] = getMockAlternativesForNode(node);
      }
      return seed;
    }
  );
  const [alternativesLoading, setAlternativesLoading] = useState(false);
  const [messages, setMessages] = useState<SandboxMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      content:
        "This simulated assistant reads the live map on the left — including nodes you add or swap. Pick a question below or ask about any component.",
    },
  ]);
  const [questionInput, setQuestionInput] = useState("");
  const [highlightedNodeIds, setHighlightedNodeIds] = useState<string[]>([]);

  const rfInstanceRef = useRef<ReactFlowInstance | null>(null);
  const lastPointerRef = useRef<{ x: number; y: number }>({ x: 320, y: 240 });
  const nodeCounterRef = useRef(1);
  const suggestTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (suggestTimerRef.current) clearTimeout(suggestTimerRef.current);
    };
  }, []);

  const domainNodes = useMemo(() => fromReactFlowNodes(nodes), [nodes]);
  const domainEdges = useMemo(() => fromReactFlowEdges(edges), [edges]);

  const selectedDomainNode = useMemo(
    () => (selectedNodeId ? (domainNodes.find((n) => n.id === selectedNodeId) ?? null) : null),
    [domainNodes, selectedNodeId]
  );

  const handleNodesChange = useCallback(
    (changes: NodeChange[]) => {
      setNodes((current) => applyNonOverlappingNodeChanges(changes, current));
    },
    [setNodes]
  );

  const handleUpdateNode = useCallback(
    (id: string, updates: Partial<StackNode>) => {
      setNodes((current) =>
        current.map((node) =>
          node.id === id ? { ...node, data: { ...node.data, ...updates } } : node
        )
      );
    },
    [setNodes]
  );

  const handleLockToggle = useCallback(
    (id: string, locked: boolean) => {
      handleUpdateNode(id, { locked });
    },
    [handleUpdateNode]
  );

  const handleDeleteNode = useCallback(
    (id: string) => {
      setNodes((current) => current.filter((n) => n.id !== id));
      setEdges((current) => current.filter((e) => e.source !== id && e.target !== id));
      setSelectedNodeId((current) => (current === id ? null : current));
      setHighlightedNodeIds((current) => current.filter((item) => item !== id));
    },
    [setEdges, setNodes]
  );

  const handleSelectNode = useCallback((id: string) => {
    setSelectedNodeId(id);
    setPanelTab("inspect");
    setHighlightedNodeIds([]);
  }, []);

  const handleAddNode = useCallback(
    (category: NodeCategory, subtype: NodeSubtype) => {
      const subtypeConfig = getSubtypeConfig(category, subtype);
      const id = `sandbox-node-${nodeCounterRef.current++}`;
      const newNode: StackNode = {
        id,
        category,
        subtype,
        name: subtypeConfig?.displayName ?? getCategoryConfig(category).displayName,
        technology: "",
        description:
          category === "note"
            ? "Capture an architecture decision or open question."
            : "Added manually in the interactive sandbox.",
        reasoning: "",
        locked: false,
        ...(category === "note" ? { noteColor: DEFAULT_NOTE_COLOR } : {}),
      };
      const draftNode: Node<StackNodeData> = {
        id,
        type: "stackNode",
        position: { x: 80, y: 120 },
        selected: true,
        data: {
          category: newNode.category,
          subtype: newNode.subtype,
          name: newNode.name,
          technology: newNode.technology,
          description: newNode.description,
          reasoning: newNode.reasoning,
          locked: newNode.locked,
          ...(newNode.noteColor ? { noteColor: newNode.noteColor } : {}),
        },
      };
      const targetPos = findNearestOpenPosition(draftNode, nodes, draftNode.position);
      const rfNode: Node<StackNodeData> = {
        ...draftNode,
        position: targetPos,
      };
      setNodes((current) => [...current.map((n) => ({ ...n, selected: false })), rfNode]);
      setAlternativesByNode((current) => ({
        ...current,
        [id]: getMockAlternativesForNode(newNode),
      }));
      setSelectedNodeId(id);
      setPanelTab("inspect");
      setHighlightedNodeIds([]);
      requestAnimationFrame(() => {
        rfInstanceRef.current?.fitView({ padding: 0.22, duration: 220 });
      });
    },
    [nodes, setNodes]
  );

  const handleConnect = useCallback((connection: Connection) => {
    if (!connection.source || !connection.target || connection.source === connection.target) return;
    const sides: ConnectionSides = {
      source: connection.sourceHandle === "right" ? "right" : "bottom",
      target: connection.targetHandle === "left" ? "left" : "top",
    };
    setConnectionPopover({
      mode: "create",
      sourceId: connection.source,
      targetId: connection.target,
      sides,
      position: lastPointerRef.current,
    });
  }, []);

  const handleConnectFromDetail = useCallback(
    (sourceId: string, targetId: string) => {
      if (sourceId === targetId) return;
      const newEdge: Edge<StackEdgeData> = {
        id: `e-${sourceId}-${targetId}-${Date.now()}`,
        type: "stackEdge",
        source: sourceId,
        target: targetId,
        data: {
          connectionType: "http",
          label: defaultEdgeLabel("http"),
        },
      };
      setEdges((current) => [...current, newEdge]);
    },
    [setEdges]
  );

  const handleEdgeTypeChange = useCallback(
    (edgeId: string, connectionType: ConnectionType) => {
      setEdges((current) =>
        current.map((edge) =>
          edge.id === edgeId
            ? { ...edge, data: { ...(edge.data ?? { label: "" }), connectionType } }
            : edge
        )
      );
    },
    [setEdges]
  );

  const handleEdgeLabelChange = useCallback(
    (edgeId: string, label: string) => {
      setEdges((current) =>
        current.map((edge) =>
          edge.id === edgeId
            ? { ...edge, data: { ...(edge.data ?? { connectionType: "http" }), label } }
            : edge
        )
      );
    },
    [setEdges]
  );

  const handleRemoveEdge = useCallback(
    (edgeId: string) => {
      setEdges((current) => current.filter((edge) => edge.id !== edgeId));
    },
    [setEdges]
  );

  const handleEdgeClick = useCallback((event: ReactMouseEvent, edge: Edge<StackEdgeData>) => {
    event.stopPropagation();
    setConnectionPopover({
      mode: "edit",
      edgeId: edge.id,
      selectedType: edge.data?.connectionType ?? "http",
      position: { x: event.clientX, y: event.clientY },
    });
  }, []);

  const handleAutoLayout = useCallback(() => {
    const next = nextMapLayout(layout);
    const fixed = new Map<string, { x: number; y: number }>();
    for (const node of nodes) {
      if (node.data.locked) fixed.set(node.id, node.position);
    }
    const positions = new Map(
      applyMapLayout(next, domainNodes, domainEdges, fixed).map((item) => [item.id, item.position])
    );
    setLayout(next);
    setNodes((current) =>
      current.map((node) => ({
        ...node,
        position: positions.get(node.id) ?? node.position,
      }))
    );
    requestAnimationFrame(() => {
      rfInstanceRef.current?.fitView({ padding: 0.2, duration: 220 });
    });
  }, [domainEdges, domainNodes, layout, nodes, setNodes]);

  const handleReset = useCallback(() => {
    const fresh = buildInitialFlowState();
    setNodes(fresh.nodes);
    setEdges(fresh.edges);
    setLayout("tiers");
    setSelectedNodeId(null);
    setHighlightedNodeIds([]);
    setConnectionPopover(null);
    const seed: Record<string, AlternativeNode[]> = {};
    for (const node of SANDBOX_INITIAL_NODES) {
      seed[node.id] = getMockAlternativesForNode(node);
    }
    setAlternativesByNode(seed);
    requestAnimationFrame(() => {
      rfInstanceRef.current?.fitView({ padding: 0.2, duration: 220 });
    });
  }, [setEdges, setNodes]);

  const handleSuggestAlternatives = useCallback(() => {
    if (!selectedDomainNode) return;
    if (suggestTimerRef.current) clearTimeout(suggestTimerRef.current);
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const apply = () => {
      setAlternativesByNode((current) => ({
        ...current,
        [selectedDomainNode.id]: getMockAlternativesForNode(selectedDomainNode),
      }));
      setAlternativesLoading(false);
    };
    if (reduced) {
      apply();
      return;
    }
    setAlternativesLoading(true);
    suggestTimerRef.current = setTimeout(apply, 260);
  }, [selectedDomainNode]);

  const handleSwapAlternative = useCallback(
    (alt: AlternativeNode) => {
      if (!selectedDomainNode) return;
      const previous: AlternativeNode = {
        name: selectedDomainNode.name,
        technology: selectedDomainNode.technology || "Previous stack",
        description: selectedDomainNode.description || "Previous choice on this map.",
        reasoning: selectedDomainNode.reasoning || "Previously selected technology.",
        category: selectedDomainNode.category,
        subtype: selectedDomainNode.subtype,
      };
      handleUpdateNode(selectedDomainNode.id, {
        technology: alt.technology,
        description: alt.description,
        reasoning: alt.reasoning,
      });
      setAlternativesByNode((current) => {
        const list = current[selectedDomainNode.id] ?? [];
        return {
          ...current,
          [selectedDomainNode.id]: [
            ...list.filter((item) => item.technology !== alt.technology),
            previous,
          ],
        };
      });
    },
    [handleUpdateNode, selectedDomainNode]
  );

  const askQuestion = useCallback(
    (rawQuestion: string) => {
      const trimmed = rawQuestion.trim();
      if (!trimmed) return;
      const result = answerSandboxQuestion(trimmed, domainNodes, domainEdges);
      const stamp = Date.now();
      setMessages((current) => [
        ...current,
        { id: `u-${stamp}`, role: "user", content: trimmed },
        { id: `a-${stamp}`, role: "assistant", content: result.text },
      ]);
      setHighlightedNodeIds(result.highlightedNodeIds);
      setQuestionInput("");
    },
    [domainEdges, domainNodes]
  );

  const handleAskSubmit = useCallback(
    (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      askQuestion(questionInput);
    },
    [askQuestion, questionInput]
  );

  // Inject live callbacks and highlight selection into StackNode / StackEdge data.
  const renderedNodes = useMemo(
    () =>
      nodes.map((node) => ({
        ...node,
        selected:
          node.id === selectedNodeId ||
          (panelTab === "ask" && highlightedNodeIds.includes(node.id)),
        data: {
          ...node.data,
          onClick: handleSelectNode,
          onLockToggle: handleLockToggle,
          onDelete: handleDeleteNode,
        },
      })),
    [
      handleDeleteNode,
      handleLockToggle,
      handleSelectNode,
      highlightedNodeIds,
      nodes,
      panelTab,
      selectedNodeId,
    ]
  );

  const renderedEdges = useMemo(
    () =>
      edges.map((edge) => ({
        ...edge,
        data: {
          connectionType: edge.data?.connectionType ?? "http",
          label: edge.data?.label ?? "",
          ...(edge.data?.sides ? { sides: edge.data.sides } : {}),
          onLabelChange: handleEdgeLabelChange,
        },
      })),
    [edges, handleEdgeLabelChange]
  );

  const nextLayoutLabel = MAP_LAYOUT_LABELS[nextMapLayout(layout)];

  return (
    <EditorDisplaySettingsProvider value={DEFAULT_EDITOR_DISPLAY_SETTINGS}>
      <MapLayoutContext.Provider value={layout}>
        <div
          onPointerMove={(event) => {
            lastPointerRef.current = { x: event.clientX, y: event.clientY };
          }}
        >
          <div className={`${styles.sandboxBar} ink-frame`}>
            <div className={styles.sandboxIdentity}>
              <p className="type-map-name m-0">Expense Approvals</p>
              <span className={styles.sandboxBadge}>
                Live editor preview · manual canvas + simulated AI
              </span>
            </div>
            <div className={styles.sandboxBarActions}>
              <Link href="/project/new" className="frame-btn">
                Open full workspace
              </Link>
            </div>
          </div>

          <div className={styles.sandboxBody}>
            <div
              className={`editor-tool-surface ink-frame ${styles.sandboxRail}`}
              data-orientation="vertical"
              role="toolbar"
              aria-label="Sandbox canvas tools"
            >
              <AddNodeDropdown onAddNode={handleAddNode} />
              <IconControl
                label="Ask the map (simulated)"
                tooltip="Ask the map (simulated)"
                surface="frame"
                tooltipPlacement="right"
                active={panelTab === "ask"}
                aria-pressed={panelTab === "ask"}
                onClick={() => {
                  setPanelTab((current) => (current === "ask" ? "inspect" : "ask"));
                  if (panelTab !== "ask") setSelectedNodeId(null);
                }}
              >
                <MessageSquare />
              </IconControl>
              <div className="ink-frame__divider" aria-hidden="true" />
              <IconControl
                label={`Auto-layout: ${nextLayoutLabel}`}
                tooltip={`Auto-layout (${nextLayoutLabel})`}
                surface="frame"
                tooltipPlacement="right"
                onClick={handleAutoLayout}
              >
                <LayoutGrid />
              </IconControl>
              <IconControl
                label="Zoom in"
                surface="frame"
                tooltipPlacement="right"
                onClick={() => rfInstanceRef.current?.zoomIn({ duration: 180 })}
              >
                <ZoomIn />
              </IconControl>
              <IconControl
                label="Zoom out"
                surface="frame"
                tooltipPlacement="right"
                onClick={() => rfInstanceRef.current?.zoomOut({ duration: 180 })}
              >
                <ZoomOut />
              </IconControl>
              <IconControl
                label="Fit map to view"
                surface="frame"
                tooltipPlacement="right"
                onClick={() => rfInstanceRef.current?.fitView({ padding: 0.2, duration: 220 })}
              >
                <Maximize2 />
              </IconControl>
              <div className="ink-frame__divider" aria-hidden="true" />
              <IconControl
                label="Reset sample map"
                surface="frame"
                tooltipPlacement="right"
                onClick={handleReset}
              >
                <RotateCcw />
              </IconControl>
            </div>

            <div className={`project-editor__canvas-column ${styles.sandboxCanvasCol}`}>
              <div
                className={`project-editor__canvas ${styles.sandboxCanvas}`}
                aria-label="Interactive architecture canvas"
              >
                <ReactFlow
                  nodes={renderedNodes}
                  edges={renderedEdges}
                  nodeTypes={nodeTypes}
                  edgeTypes={edgeTypes}
                  onInit={(instance) => {
                    rfInstanceRef.current = instance;
                    requestAnimationFrame(() => instance.fitView({ padding: 0.2 }));
                  }}
                  onNodesChange={handleNodesChange}
                  onEdgesChange={onEdgesChange}
                  onConnect={handleConnect}
                  onEdgeClick={handleEdgeClick}
                  onPaneClick={() => {
                    setSelectedNodeId(null);
                    setConnectionPopover(null);
                  }}
                  deleteKeyCode={null}
                  nodesFocusable={false}
                  fitView
                  fitViewOptions={{ padding: 0.2, minZoom: 0.35, maxZoom: 1 }}
                  snapToGrid
                  snapGrid={[20, 20]}
                  zoomOnScroll={false}
                  preventScrolling={false}
                  minZoom={0.35}
                  maxZoom={1.75}
                  proOptions={{ hideAttribution: true }}
                >
                  <Background
                    variant={BackgroundVariant.Dots}
                    gap={22}
                    size={1.2}
                    color="var(--dot)"
                  />
                </ReactFlow>
              </div>
              <EdgeLegend />
            </div>

            <div className={styles.sandboxInspector}>
              <div className={styles.sandboxTabs} role="tablist" aria-label="Sandbox inspector">
                <button
                  type="button"
                  role="tab"
                  aria-selected={panelTab === "inspect"}
                  className={styles.sandboxTab}
                  onClick={() => setPanelTab("inspect")}
                >
                  Inspect node
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={panelTab === "ask"}
                  className={styles.sandboxTab}
                  onClick={() => {
                    setPanelTab("ask");
                    setSelectedNodeId(null);
                  }}
                >
                  <Sparkles aria-hidden="true" className="size-3.5" />
                  Ask the map
                </button>
              </div>

              {panelTab === "inspect" && selectedDomainNode ? (
                <div className={styles.sandboxDetailWrap}>
                  <NodeDetailPanel
                    node={selectedDomainNode}
                    open
                    onUpdate={handleUpdateNode}
                    onDelete={handleDeleteNode}
                    onClose={() => setSelectedNodeId(null)}
                    nodes={domainNodes}
                    edges={domainEdges}
                    onConnectNode={handleConnectFromDetail}
                    onEdgeTypeChange={handleEdgeTypeChange}
                    onEdgeLabelChange={handleEdgeLabelChange}
                    onRemoveEdge={handleRemoveEdge}
                    alternatives={alternativesByNode[selectedDomainNode.id] ?? []}
                    alternativesLoading={alternativesLoading}
                    onSuggestAlternatives={handleSuggestAlternatives}
                    onSwapAlternative={handleSwapAlternative}
                  />
                </div>
              ) : panelTab === "inspect" ? (
                <div className={styles.sandboxOverview}>
                  <p className="type-subhead m-0">Try the live canvas</p>
                  <p className="type-small m-0 text-ink2">
                    Click any node to edit its stack, lock it, or swap simulated AI alternatives.
                    Use <strong>+</strong> on the toolbar to add nodes, or drag between handles to
                    connect them.
                  </p>
                  <div className={styles.sandboxNodeListWrap}>
                    <p className="type-label m-0 text-ink">Components on this map</p>
                    <ul className={styles.sandboxNodeList}>
                      {domainNodes.map((node) => {
                        const cat = getCategoryConfig(node.category);
                        return (
                          <li key={node.id}>
                            <button
                              type="button"
                              className={styles.sandboxNodePick}
                              onClick={() => handleSelectNode(node.id)}
                            >
                              <span
                                className={`${styles.sandboxNodeDot} type-tag`}
                                style={{ backgroundColor: cat.fill, color: cat.foreground }}
                              >
                                {cat.displayName}
                              </span>
                              <span className={styles.sandboxNodePickText}>
                                <span className="font-semibold text-ink">{node.name}</span>
                                {node.technology ? (
                                  <span className="font-utility text-xs text-ink2">
                                    {node.technology}
                                  </span>
                                ) : null}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </div>
              ) : (
                <div className={styles.sandboxChat} data-testid="sandbox-ask-panel">
                  <div className={styles.sandboxChatHeader}>
                    <span className="type-small text-ink2">
                      Simulated AI · no key needed · reads your live canvas
                    </span>
                  </div>
                  <div className={styles.sandboxChatMessages} aria-live="polite">
                    {messages.map((msg) => (
                      <div key={msg.id} className={styles.sandboxChatMsg} data-role={msg.role}>
                        <span className="type-who text-ink2">
                          {msg.role === "user" ? "You" : "StackHatch (demo)"}
                        </span>
                        <p className="type-small m-0 text-ink">{msg.content}</p>
                      </div>
                    ))}
                  </div>
                  <div className={styles.sandboxStarters}>
                    {SANDBOX_STARTER_QUESTIONS.map((q) => (
                      <button
                        key={q}
                        type="button"
                        className={styles.sandboxStarterBtn}
                        onClick={() => askQuestion(q)}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                  <form noValidate onSubmit={handleAskSubmit} className={styles.sandboxChatForm}>
                    <label htmlFor="sandbox-ask-input" className="sr-only">
                      Ask the sample map
                    </label>
                    <input
                      id="sandbox-ask-input"
                      type="text"
                      value={questionInput}
                      onChange={(event) => setQuestionInput(event.target.value)}
                      placeholder="Ask about any node on the map..."
                      className="field-input min-w-0 flex-1"
                    />
                    <button type="submit" className="btn btn--primary" aria-label="Send question">
                      <Send className="size-4" aria-hidden="true" />
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>

          {connectionPopover ? (
            <ConnectionTypeSelector
              position={connectionPopover.position}
              selectedType={
                connectionPopover.mode === "edit" ? connectionPopover.selectedType : undefined
              }
              onSelect={(connectionType) => {
                if (connectionPopover.mode === "create") {
                  const newEdge: Edge<StackEdgeData> = {
                    id: `e-${connectionPopover.sourceId}-${connectionPopover.targetId}-${Date.now()}`,
                    type: "stackEdge",
                    source: connectionPopover.sourceId,
                    target: connectionPopover.targetId,
                    sourceHandle: connectionPopover.sides.source === "right" ? "right" : null,
                    targetHandle: connectionPopover.sides.target === "left" ? "left" : null,
                    data: {
                      connectionType,
                      label: defaultEdgeLabel(connectionType),
                      sides: connectionPopover.sides,
                    },
                  };
                  setEdges((current) => [...current, newEdge]);
                } else {
                  handleEdgeTypeChange(connectionPopover.edgeId, connectionType);
                }
                setConnectionPopover(null);
              }}
              onDelete={
                connectionPopover.mode === "edit"
                  ? () => {
                      handleRemoveEdge(connectionPopover.edgeId);
                      setConnectionPopover(null);
                    }
                  : undefined
              }
              onCancel={() => setConnectionPopover(null)}
            />
          ) : null}
        </div>
      </MapLayoutContext.Provider>
    </EditorDisplaySettingsProvider>
  );
}

/**
 * Interactive landing-page Workbench powered by the real React Flow engine,
 * with manual node creation/editing and local simulated AI features.
 * Guards mount behind hydration + ResizeObserver so SSR and jsdom tests stay clean.
 */
export default function LandingSandbox() {
  const hydrated = useHydrated();
  const canRenderFlow = hydrated && typeof ResizeObserver !== "undefined";

  return (
    <div className={styles.sandbox} data-testid="landing-sandbox">
      {canRenderFlow ? (
        <ReactFlowProvider>
          <LandingSandboxEngine />
        </ReactFlowProvider>
      ) : (
        <>
          <div className={`${styles.sandboxBar} ink-frame`}>
            <div className={styles.sandboxIdentity}>
              <p className="type-map-name m-0">Expense Approvals</p>
              <span className={styles.sandboxBadge}>
                Live editor preview · manual canvas + simulated AI
              </span>
            </div>
            <div className={styles.sandboxBarActions}>
              <Link href="/project/new" className="frame-btn">
                Open full workspace
              </Link>
            </div>
          </div>
          <div className={styles.sandboxFallbackBody}>
            <p className="type-ui m-0 text-ink2">
              Interactive architecture canvas: Expense Portal, Expense API, Identity &amp; SSO,
              Policy Engine, and Ledger Store.
            </p>
          </div>
        </>
      )}
    </div>
  );
}

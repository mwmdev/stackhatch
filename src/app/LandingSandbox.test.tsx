import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useState, type ReactNode } from "react";
import type { StackNode } from "@/types/stack";
import {
  answerSandboxQuestion,
  getMockAlternativesForNode,
  SANDBOX_INITIAL_EDGES,
  SANDBOX_INITIAL_NODES,
} from "./landing-sandbox-data";
import LandingSandbox from "./LandingSandbox";

vi.mock("reactflow", () => ({
  __esModule: true,
  default: ({
    nodes,
    children,
  }: {
    nodes: {
      id: string;
      data: { name: string; technology: string; onClick?: (id: string) => void };
    }[];
    children?: ReactNode;
  }) => (
    <div data-testid="mock-react-flow">
      {nodes.map((node) => (
        <button
          key={node.id}
          type="button"
          data-testid={`rf-node-${node.id}`}
          onClick={() => node.data.onClick?.(node.id)}
        >
          {node.data.name} ({node.data.technology})
        </button>
      ))}
      {children}
    </div>
  ),
  ReactFlowProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  Background: () => null,
  BackgroundVariant: { Dots: "dots" },
  Handle: () => null,
  Position: { Top: "top", Bottom: "bottom", Left: "left", Right: "right" },
  BaseEdge: () => null,
  EdgeLabelRenderer: ({ children }: { children: ReactNode }) => <>{children}</>,
  getBezierPath: () => ["M0 0", 0, 0],
  useStore: () => null,
  useNodesState: <T,>(initial: T[]) => {
    const [nodes, setNodes] = useState(initial);
    return [nodes, setNodes, vi.fn()];
  },
  useEdgesState: <T,>(initial: T[]) => {
    const [edges, setEdges] = useState(initial);
    return [edges, setEdges, vi.fn()];
  },
}));

describe("landing-sandbox-data", () => {
  it("provides curated alternatives for initial nodes and category fallbacks for manual nodes", () => {
    const auth = SANDBOX_INITIAL_NODES.find((n) => n.id === "auth")!;
    const authAlts = getMockAlternativesForNode(auth);
    expect(authAlts.map((a) => a.technology)).toContain("Keycloak · Self-hosted");

    const manualCache: StackNode = {
      id: "custom-cache",
      category: "data",
      subtype: "cache",
      name: "Session Cache",
      technology: "Memcached",
      description: "",
      reasoning: "",
      locked: false,
    };
    const cacheAlts = getMockAlternativesForNode(manualCache);
    expect(cacheAlts.length).toBeGreaterThanOrEqual(2);
    expect(cacheAlts[0].category).toBe("data");
  });

  it("answers starter questions and dynamically inspects user-added nodes", () => {
    const nodes = [...SANDBOX_INITIAL_NODES];
    const edges = [...SANDBOX_INITIAL_EDGES];

    const approval = answerSandboxQuestion("How does an expense claim get approved?", nodes, edges);
    expect(approval.text).toContain("Expense Portal");
    expect(approval.highlightedNodeIds).toEqual(["portal", "api", "policy", "db"]);

    const outage = answerSandboxQuestion("What breaks if Identity & SSO is down?", nodes, edges);
    expect(outage.text).toContain("Expense API");
    expect(outage.highlightedNodeIds).toContain("auth");

    const locked = answerSandboxQuestion("Which nodes are locked?", nodes, edges);
    expect(locked.text).toContain("Expense API");
    expect(locked.highlightedNodeIds).toEqual(["api"]);

    const withRedis: StackNode[] = [
      ...nodes,
      {
        id: "cache-1",
        category: "data",
        subtype: "cache",
        name: "Redis Cache",
        technology: "Redis 7",
        description: "Caches hot policy evaluations.",
        reasoning: "",
        locked: false,
      },
    ];
    const redisAnswer = answerSandboxQuestion("What does Redis Cache do?", withRedis, edges);
    expect(redisAnswer.text).toContain("Redis Cache");
    expect(redisAnswer.text).toContain("Caches hot policy evaluations.");
    expect(redisAnswer.highlightedNodeIds).toEqual(["cache-1"]);
  });
});

describe("LandingSandbox", () => {
  const originalResizeObserver = globalThis.ResizeObserver;

  beforeEach(() => {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  });

  afterEach(() => {
    globalThis.ResizeObserver = originalResizeObserver;
  });

  it("supports manual node creation, alternative swapping, and simulated Ask the map", () => {
    render(<LandingSandbox />);

    const sandbox = screen.getByTestId("landing-sandbox");
    expect(within(sandbox).getByTestId("rf-node-api")).toHaveTextContent("Expense API");

    // Open Identity & SSO and swap to Keycloak
    fireEvent.click(within(sandbox).getByTestId("rf-node-auth"));
    expect(within(sandbox).getByTestId("node-detail-panel")).toBeInTheDocument();
    const swapButtons = within(sandbox).getAllByRole("button", { name: "Swap" });
    fireEvent.click(swapButtons[0]);
    expect(within(sandbox).getByTestId("rf-node-auth")).toHaveTextContent("Keycloak · Self-hosted");

    // Add a manual node from the rail
    fireEvent.click(within(sandbox).getByTestId("add-node-button"));
    fireEvent.click(within(sandbox).getByTestId("category-data"));
    fireEvent.click(within(sandbox).getByTestId("subtype-cache"));
    expect(within(sandbox).getByLabelText("Node name")).toHaveValue("Cache");

    // Ask the map using simulated assistant
    fireEvent.click(within(sandbox).getByRole("tab", { name: /Ask the map/ }));
    const askPanel = within(sandbox).getByTestId("sandbox-ask-panel");
    fireEvent.click(within(askPanel).getByRole("button", { name: "Summarize the current map" }));
    expect(askPanel).toHaveTextContent("6 components");
    expect(askPanel).toHaveTextContent("Cache");
  });
});

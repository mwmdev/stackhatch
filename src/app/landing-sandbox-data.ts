import type { AlternativeNode, NodeCategory, StackEdge, StackNode } from "@/types/stack";

/**
 * Initial simple architecture map for the landing page's interactive Workbench.
 * Stays purely in memory (never written to IndexedDB) and requires no API key.
 */
export const SANDBOX_INITIAL_NODES: readonly StackNode[] = [
  {
    id: "portal",
    category: "client",
    subtype: "web-app",
    name: "Expense Portal",
    technology: "Next.js 16 · React 19",
    description: "Employee expense submission UI and manager approval queue.",
    reasoning:
      "Keeps presentation stateless and delegates every policy check and payout mutation to Expense API.",
    locked: false,
    evidence: ["apps/web/app/claims/page.tsx", "apps/web/lib/api-client.ts"],
  },
  {
    id: "api",
    category: "api",
    subtype: "rest-api",
    name: "Expense API",
    technology: "Node.js · Hono",
    description: "Authenticated REST boundary for claims, approvals, and receipts.",
    reasoning:
      "Locked core boundary: validates OIDC tokens, calls Policy Engine before persisting, and enforces idempotent payouts.",
    locked: true,
    evidence: ["services/api/src/routes/claims.ts", "services/api/src/middleware/auth.ts"],
  },
  {
    id: "auth",
    category: "external",
    subtype: "oauth-provider",
    name: "Identity & SSO",
    technology: "Auth0 · OIDC",
    description: "Corporate SAML/OIDC login and role claims.",
    reasoning:
      "Offloads enterprise SSO and MFA so the internal API never stores user passwords or recovery flows.",
    locked: false,
    evidence: ["services/api/src/auth/jwks.ts"],
  },
  {
    id: "policy",
    category: "services",
    subtype: "custom",
    name: "Policy Engine",
    technology: "TypeScript · OPA",
    description: "Evaluates spend limits, receipt rules, and approver routing.",
    reasoning:
      "Isolates finance rules from HTTP transport so limits can be tested and audited independently.",
    locked: false,
    evidence: ["services/policy/rules/limits.rego", "services/policy/src/evaluate.ts"],
  },
  {
    id: "db",
    category: "data",
    subtype: "sql-db",
    name: "Ledger Store",
    technology: "PostgreSQL 17",
    description: "Append-only ledger of claims, approval decisions, and audit timestamps.",
    reasoning:
      "ACID transactions and row-level security protect financial records without introducing distributed state.",
    locked: false,
    evidence: ["prisma/schema.prisma", "db/migrations/004_ledger.sql"],
  },
];

export const SANDBOX_INITIAL_POSITIONS: Readonly<Record<string, { x: number; y: number }>> = {
  portal: { x: 240, y: 0 },
  api: { x: 240, y: 150 },
  auth: { x: -60, y: 310 },
  policy: { x: 240, y: 310 },
  db: { x: 540, y: 310 },
};

export const SANDBOX_INITIAL_EDGES: readonly StackEdge[] = [
  {
    id: "e-portal-api",
    source: "portal",
    target: "api",
    connectionType: "http",
    label: "Submit & list claims",
  },
  {
    id: "e-api-auth",
    source: "api",
    target: "auth",
    connectionType: "grpc",
    label: "Verify OIDC token",
  },
  {
    id: "e-api-policy",
    source: "api",
    target: "policy",
    connectionType: "http",
    label: "Check spend rules",
  },
  {
    id: "e-api-db",
    source: "api",
    target: "db",
    connectionType: "tcp",
    label: "Write ledger rows",
  },
  {
    id: "e-policy-db",
    source: "policy",
    target: "db",
    connectionType: "tcp",
    label: "Read limits",
    sides: { source: "right", target: "left" },
  },
];

const CURATED_ALTERNATIVES: Record<string, AlternativeNode[]> = {
  portal: [
    {
      name: "Expense Portal",
      technology: "Remix · React Router",
      description: "Nested route loaders and progressive form mutations with less client state.",
      reasoning: "Simplifies approval forms when server-rendered mutations fit the workflow.",
      category: "client",
      subtype: "web-app",
    },
    {
      name: "Expense Portal",
      technology: "Vite · React SPA",
      description: "Static bundle on a CDN with zero server runtime to operate.",
      reasoning: "Cuts hosting complexity for internal tools behind SSO.",
      category: "client",
      subtype: "web-app",
    },
  ],
  api: [
    {
      name: "Expense API",
      technology: "Fastify · TypeScript",
      description:
        "Built-in JSON Schema validation, structured logging, and mature plugin ecosystem.",
      reasoning:
        "Strong request validation and predictable latency under bursty month-end filings.",
      category: "api",
      subtype: "rest-api",
    },
    {
      name: "Expense API",
      technology: "Go · chi",
      description: "Single static binary with low memory overhead and straightforward concurrency.",
      reasoning: "Trims container footprint if the team already ships Go services.",
      category: "api",
      subtype: "rest-api",
    },
  ],
  auth: [
    {
      name: "Identity & SSO",
      technology: "Keycloak · Self-hosted",
      description: "Self-hosted SAML and OIDC without per-MAU SaaS billing.",
      reasoning: "Predictable cost for agencies or regulated deployments that must stay on-prem.",
      category: "external",
      subtype: "oauth-provider",
    },
    {
      name: "Identity & SSO",
      technology: "WorkOS",
      description: "Enterprise SSO plus drop-in SCIM directory sync for client organizations.",
      reasoning: "Reduces custom onboarding work when syncing manager hierarchies.",
      category: "external",
      subtype: "oauth-provider",
    },
  ],
  policy: [
    {
      name: "Policy Engine",
      technology: "In-process TypeScript rules",
      description: "Removes a network hop by evaluating spend rules directly inside Expense API.",
      reasoning: "Better fit for small teams until finance needs independent policy deploys.",
      category: "services",
      subtype: "custom",
    },
    {
      name: "Policy Engine",
      technology: "Cedar Policy",
      description: "Strongly typed authorization policies with formal schema checks.",
      reasoning: "Catches malformed approval rules at CI time before release.",
      category: "services",
      subtype: "custom",
    },
  ],
  db: [
    {
      name: "Ledger Store",
      technology: "SQLite · Litestream",
      description: "Single-node simplicity with continuous S3 WAL replication.",
      reasoning: "Enough throughput for internal expense apps with minimal ops overhead.",
      category: "data",
      subtype: "sql-db",
    },
    {
      name: "Ledger Store",
      technology: "CockroachDB",
      description: "Postgres-compatible distributed SQL for multi-region finance operations.",
      reasoning: "Adds active-active resilience if approvals must survive regional outages.",
      category: "data",
      subtype: "sql-db",
    },
  ],
};

const CATEGORY_FALLBACK_ALTERNATIVES: Record<
  Exclude<NodeCategory, "note">,
  { technology: string; description: string; reasoning: string }[]
> = {
  client: [
    {
      technology: "Next.js · React",
      description: "Hybrid server rendering and static assets in one codebase.",
      reasoning: "Covers both public pages and interactive workflows.",
    },
    {
      technology: "Vite · TypeScript",
      description: "Fast static client bundle with no frontend server to maintain.",
      reasoning: "Keeps deployment simple when all data comes from APIs.",
    },
  ],
  api: [
    {
      technology: "Hono · Node.js",
      description: "Lightweight typed routing with minimal framework overhead.",
      reasoning: "Easy to audit and deploy across Node or edge runtimes.",
    },
    {
      technology: "FastAPI · Python",
      description: "Schema-driven endpoints with automatic OpenAPI generation.",
      reasoning: "Strong fit when sharing code with Python data or ML pipelines.",
    },
  ],
  services: [
    {
      technology: "BullMQ · Node Worker",
      description: "Redis-backed background jobs with retries and backoff.",
      reasoning: "Keeps slow side effects off the synchronous request path.",
    },
    {
      technology: "Go Worker Service",
      description: "Compiled worker binary with low idle memory.",
      reasoning: "Predictable throughput for high-volume background processing.",
    },
  ],
  data: [
    {
      technology: "PostgreSQL 17",
      description: "Relational integrity, JSONB flexibility, and proven operational tooling.",
      reasoning: "Default workhorse for transactional and analytical reads.",
    },
    {
      technology: "Valkey · Redis-compatible",
      description: "Open-source in-memory cache and rate-limit store.",
      reasoning: "Cuts database load for hot lookups and short-lived sessions.",
    },
  ],
  infrastructure: [
    {
      technology: "Caddy Reverse Proxy",
      description: "Automatic TLS and concise configuration with static file serving.",
      reasoning: "Low-ceremony ingress for small teams and self-hosted stacks.",
    },
    {
      technology: "Cloudflare Edge",
      description: "Global CDN caching, WAF rules, and DDoS mitigation at the edge.",
      reasoning: "Absorbs spikes before traffic hits origin infrastructure.",
    },
  ],
  external: [
    {
      technology: "Self-hosted Open Source",
      description: "Run an equivalent open-source service inside your own VPC.",
      reasoning: "Removes vendor lock-in and keeps sensitive traffic internal.",
    },
    {
      technology: "Managed SaaS API",
      description: "Delegate maintenance, compliance, and uptime to a dedicated provider.",
      reasoning: "Faster time to ship when the capability is not core IP.",
    },
  ],
};

/** Returns realistic mock alternatives for either an initial node or a user-created node. */
export function getMockAlternativesForNode(node: StackNode): AlternativeNode[] {
  if (node.category === "note") return [];
  const curated = CURATED_ALTERNATIVES[node.id];
  if (curated) {
    return curated.filter(
      (alt) => alt.technology.toLowerCase() !== node.technology.trim().toLowerCase()
    );
  }
  const templates = CATEGORY_FALLBACK_ALTERNATIVES[node.category];
  return templates
    .filter((alt) => alt.technology.toLowerCase() !== node.technology.trim().toLowerCase())
    .map((alt) => ({
      name: node.name,
      technology: alt.technology,
      description: alt.description,
      reasoning: alt.reasoning,
      category: node.category,
      subtype: node.subtype,
    }));
}

export interface SandboxChatAnswer {
  text: string;
  highlightedNodeIds: string[];
}

export const SANDBOX_STARTER_QUESTIONS: readonly string[] = [
  "How does an expense claim get approved?",
  "What breaks if Identity & SSO is unreachable?",
  "Summarize the current map",
];

/**
 * Deterministic mock assistant that reads the live nodes and edges currently on
 * the sandbox canvas — including nodes the visitor manually added, renamed,
 * locked, connected, or swapped. Never calls an external API.
 */
export function answerSandboxQuestion(
  question: string,
  nodes: StackNode[],
  edges: StackEdge[]
): SandboxChatAnswer {
  const normalized = question.trim().toLowerCase();
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const nameOf = (id: string) => byId.get(id)?.name ?? id;

  // 1. Starter flow question
  if (
    normalized.includes("approved") ||
    normalized.includes("claim") ||
    normalized.includes("flow")
  ) {
    const portal = byId.get("portal");
    const api = byId.get("api");
    const policy = byId.get("policy");
    const db = byId.get("db");
    if (portal && api && policy && db) {
      return {
        text: `${portal.name} (${portal.technology || "client"}) posts the claim to ${api.name} (${api.technology || "API"}). ${api.name} checks spend rules with ${policy.name} (${policy.technology || "service"}) and writes the approved or pending record to ${db.name} (${db.technology || "store"}).`,
        highlightedNodeIds: ["portal", "api", "policy", "db"],
      };
    }
  }

  // 2. Failure / auth impact question
  if (
    normalized.includes("break") ||
    normalized.includes("down") ||
    normalized.includes("unreachable") ||
    normalized.includes("sso") ||
    normalized.includes("identity")
  ) {
    const auth = nodes.find(
      (n) =>
        n.id === "auth" ||
        n.name.toLowerCase().includes("identity") ||
        n.name.toLowerCase().includes("auth") ||
        n.subtype === "oauth-provider"
    );
    if (auth) {
      const linkedEdges = edges.filter((e) => e.source === auth.id || e.target === auth.id);
      const neighbors = linkedEdges.map((e) => (e.source === auth.id ? e.target : e.source));
      const neighborNames = neighbors.map(nameOf);
      const dependents =
        neighborNames.length > 0
          ? `Directly affects ${neighborNames.join(", ")}.`
          : "Nothing currently connects to it on this map.";
      return {
        text: `If ${auth.name} (${auth.technology || "auth"}) is unreachable, new logins and uncached token checks fail. ${dependents} Existing sessions only survive until cached JWKS keys expire.`,
        highlightedNodeIds: [auth.id, ...neighbors],
      };
    }
  }

  // 3. Locked components question
  if (normalized.includes("lock")) {
    const locked = nodes.filter((n) => n.locked);
    if (locked.length === 0) {
      return {
        text: "No components are locked right now. Open any node and click the lock icon to keep its place and details fixed during edits or Auto-layout.",
        highlightedNodeIds: [],
      };
    }
    return {
      text: `Locked on this map (${locked.length}): ${locked.map((n) => `${n.name}${n.technology ? ` (${n.technology})` : ""}`).join(", ")}. Auto-layout keeps these pinned in place.`,
      highlightedNodeIds: locked.map((n) => n.id),
    };
  }

  // 4. Question mentioning a specific live node by name or technology (including user-added ones!)
  const matchedNodes = nodes.filter((node) => {
    const tokens = [node.name, node.technology]
      .join(" ")
      .toLowerCase()
      .split(/[\s·,/()-]+/)
      .filter((token) => token.length >= 3);
    return tokens.some((token) => normalized.includes(token));
  });

  if (
    matchedNodes.length > 0 &&
    !normalized.includes("summarize") &&
    !normalized.includes("summary")
  ) {
    const focus = matchedNodes[0];
    const outgoing = edges.filter((e) => e.source === focus.id);
    const incoming = edges.filter((e) => e.target === focus.id);
    const connectedIds = [
      focus.id,
      ...outgoing.map((e) => e.target),
      ...incoming.map((e) => e.source),
    ];
    const parts: string[] = [
      `${focus.name}${focus.technology ? ` (${focus.technology})` : ""} is a ${focus.category} node${focus.locked ? " and is currently locked" : ""}.`,
    ];
    if (focus.reasoning) parts.push(focus.reasoning);
    else if (focus.description) parts.push(focus.description);
    if (incoming.length > 0) {
      parts.push(
        `Receives traffic from ${incoming.map((e) => `${nameOf(e.source)} via ${e.connectionType.toUpperCase()}`).join(", ")}.`
      );
    }
    if (outgoing.length > 0) {
      parts.push(
        `Connects to ${outgoing.map((e) => `${nameOf(e.target)} via ${e.connectionType.toUpperCase()}`).join(", ")}.`
      );
    }
    if (incoming.length === 0 && outgoing.length === 0) {
      parts.push(
        "It has no connections yet — drag from one of its handles to wire it into the stack."
      );
    }
    return {
      text: parts.join(" "),
      highlightedNodeIds: [...new Set(connectedIds)],
    };
  }

  // 5. General live map summary
  const components = nodes.filter((n) => n.category !== "note");
  const notes = nodes.filter((n) => n.category === "note");
  const lockedCount = components.filter((n) => n.locked).length;
  const listed = components
    .map((n) => `${n.name}${n.technology ? ` (${n.technology})` : ""}`)
    .join(", ");
  return {
    text: `This map has ${components.length} component${components.length === 1 ? "" : "s"}${notes.length > 0 ? `, ${notes.length} note${notes.length === 1 ? "" : "s"},` : ""} and ${edges.length} connection${edges.length === 1 ? "" : "s"}${lockedCount > 0 ? ` (${lockedCount} locked)` : ""}: ${listed || "none yet"}. Try adding a node from the + rail, swapping an alternative, or asking about any component by name.`,
    highlightedNodeIds: components.map((n) => n.id),
  };
}

import React, { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Background,
  Controls,
  MiniMap,
  ReactFlow,
  MarkerType,
  type Node,
  type Edge,
  Handle,
  Position,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { GitBranch, Info, X } from "lucide-react";
import { decisionsApi } from "../services/decisions";
import { EmptyState, ErrorState, LoadingState } from "../components/common/States";
import { StatusBadge } from "../components/common/StatusBadge";

const NODE_STYLES: Record<string, { border: string; bg: string; badge: string }> = {
  Applicant: { border: "border-blue-500/60", bg: "bg-blue-950/80", badge: "text-blue-300" },
  Application: { border: "border-indigo-500/60", bg: "bg-indigo-950/80", badge: "text-indigo-300" },
  Source: { border: "border-slate-500/60", bg: "bg-slate-900/90", badge: "text-slate-300" },
  Evidence: { border: "border-cyan-500/70", bg: "bg-cyan-950/80", badge: "text-cyan-300" },
  ExtractedFact: { border: "border-teal-500/60", bg: "bg-teal-950/80", badge: "text-teal-300" },
  Conflict: { border: "border-rose-500/80", bg: "bg-rose-950/85", badge: "text-rose-300" },
  Policy: { border: "border-amber-500/70", bg: "bg-amber-950/80", badge: "text-amber-300" },
  Decision: { border: "border-violet-500/80", bg: "bg-violet-950/90", badge: "text-violet-200" },
  Outcome: { border: "border-emerald-500/70", bg: "bg-emerald-950/85", badge: "text-emerald-300" },
};

const CustomGraphNode: React.FC<{ data: Record<string, unknown> }> = ({ data }) => {
  const nodeType = String(data.nodeType || "Evidence");
  const st = NODE_STYLES[nodeType] || NODE_STYLES.Evidence;
  return (
    <div
      className={`min-w-[205px] max-w-[235px] rounded-xl border-2 ${st.border} ${st.bg} text-white px-3 py-2.5 shadow-lg`}
    >
      <Handle type="target" position={Position.Left} className="!bg-cyan-400 !w-2 !h-2" />
      <div className={`text-[10px] font-bold uppercase tracking-wider ${st.badge}`}>{nodeType}</div>
      <div className="text-xs font-semibold mt-0.5 leading-snug">{String(data.label || "")}</div>
      {Boolean(data.subtitle) && (
        <div className="text-[10px] text-slate-300/85 mt-1 truncate">{String(data.subtitle)}</div>
      )}
      <Handle type="source" position={Position.Right} className="!bg-cyan-400 !w-2 !h-2" />
    </div>
  );
};

const nodeTypes = {
  Applicant: CustomGraphNode,
  Application: CustomGraphNode,
  Source: CustomGraphNode,
  Evidence: CustomGraphNode,
  ExtractedFact: CustomGraphNode,
  Conflict: CustomGraphNode,
  Policy: CustomGraphNode,
  Decision: CustomGraphNode,
  Outcome: CustomGraphNode,
};

export const EvidenceGraph: React.FC = () => {
  const { decisionId: routeDecisionId } = useParams<{ decisionId: string }>();
  const navigate = useNavigate();

  const decisionsQuery = useQuery({
    queryKey: ["decisions-for-graph"],
    queryFn: () => decisionsApi.list(),
  });

  const [selectedDecisionId, setSelectedDecisionId] = useState<string>(routeDecisionId || "");
  const [nodeTypeFilter, setNodeTypeFilter] = useState<string>("ALL");
  const [edgeFocus, setEdgeFocus] = useState<"ALL" | "conflict" | "supporting">("ALL");
  const [selectedNode, setSelectedNode] = useState<Node | null>(null);

  useEffect(() => {
    if (routeDecisionId) {
      setSelectedDecisionId(routeDecisionId);
    } else if (!selectedDecisionId && decisionsQuery.data && decisionsQuery.data.length > 0) {
      // Prefer a conflict scenario first (like Rahul Sharma) if present
      const preferred =
        decisionsQuery.data.find((d) => d.conflicts_count > 0) || decisionsQuery.data[0];
      setSelectedDecisionId(preferred.id);
    }
  }, [routeDecisionId, decisionsQuery.data, selectedDecisionId]);

  const graphQuery = useQuery({
    queryKey: ["decision-graph", selectedDecisionId],
    queryFn: () => decisionsApi.getGraph(selectedDecisionId),
    enabled: Boolean(selectedDecisionId),
  });

  const { flowNodes, flowEdges } = useMemo(() => {
    if (!graphQuery.data) return { flowNodes: [] as Node[], flowEdges: [] as Edge[] };

    const visibleNodes = graphQuery.data.nodes.filter(
      (n) => nodeTypeFilter === "ALL" || n.type === nodeTypeFilter
    );
    const visibleIds = new Set(visibleNodes.map((n) => n.id));

    const nodes: Node[] = visibleNodes.map((n) => ({
      id: n.id,
      type: n.type,
      position: n.position,
      data: n.data,
    }));

    const edges: Edge[] = graphQuery.data.edges
      .filter((e) => visibleIds.has(e.source) && visibleIds.has(e.target))
      .filter((e) => edgeFocus === "ALL" || e.data.highlight === edgeFocus)
      .map((e) => {
        const isConflict = e.data.highlight === "conflict";
        const isSupport = e.data.highlight === "supporting";
        const stroke = isConflict ? "#F43F5E" : isSupport ? "#10B981" : "#64748B";
        return {
          id: e.id,
          source: e.source,
          target: e.target,
          type: "smoothstep",
          label: e.label,
          animated: isConflict,
          style: { stroke, strokeWidth: isConflict ? 2.5 : 1.6 },
          labelStyle: { fill: "#CBD5E1", fontSize: 10, fontWeight: 600 },
          labelBgStyle: { fill: "#0B132B", fillOpacity: 0.85 },
          markerEnd: { type: MarkerType.ArrowClosed, color: stroke },
        };
      });

    return { flowNodes: nodes, flowEdges: edges };
  }, [graphQuery.data, nodeTypeFilter, edgeFocus]);

  if (decisionsQuery.isLoading) return <LoadingState label="Loading decision list..." />;
  if (!decisionsQuery.data || decisionsQuery.data.length === 0) {
    return (
      <EmptyState
        title="No Decisions Available for Evidence Graph"
        description="Load the demonstration dataset or run a new decision to explore the interactive NetworkX evidence graph."
        action={
          <button
            onClick={() => navigate("/new-decision")}
            className="px-4 py-2 rounded-xl bg-cyan-600 text-white text-sm font-medium"
          >
            Create New Decision
          </button>
        }
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <GitBranch className="w-6 h-6 text-cyan-500" />
            Interactive Evidence Graph
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Generated dynamically from NetworkX backend records. Click any node to inspect source provenance, extracted facts, and decision impact.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedDecisionId}
            onChange={(e) => {
              setSelectedNode(null);
              setSelectedDecisionId(e.target.value);
            }}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-navy-900 text-xs font-medium"
          >
            {decisionsQuery.data.map((d) => (
              <option key={d.id} value={d.id}>
                {d.applicant_name} ({d.application_code}) — {d.result} [{d.conflicts_count} conflicts]
              </option>
            ))}
          </select>

          <select
            value={nodeTypeFilter}
            onChange={(e) => setNodeTypeFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-navy-900 text-xs"
          >
            <option value="ALL">All Node Types</option>
            {(graphQuery.data?.stats.node_types || []).map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <select
            value={edgeFocus}
            onChange={(e) => setEdgeFocus(e.target.value as "ALL" | "conflict" | "supporting")}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-navy-900 text-xs"
          >
            <option value="ALL">All Relationships</option>
            <option value="conflict">Highlight Conflicts Only</option>
            <option value="supporting">Highlight Supporting Path</option>
          </select>
        </div>
      </div>

      {graphQuery.isLoading ? (
        <LoadingState label="Constructing NetworkX evidence graph..." />
      ) : graphQuery.isError ? (
        <ErrorState message={(graphQuery.error as Error).message} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
          <div className="lg:col-span-3 h-[640px] rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-950 overflow-hidden relative">
            <ReactFlow
              nodes={flowNodes}
              edges={flowEdges}
              nodeTypes={nodeTypes}
              onNodeClick={(_evt, node) => setSelectedNode(node)}
              fitView
              minZoom={0.2}
              maxZoom={1.8}
            >
              <Background color="#1e293b" gap={20} />
              <Controls />
              <MiniMap
                nodeColor={(n) =>
                  n.type === "Conflict"
                    ? "#F43F5E"
                    : n.type === "Decision"
                    ? "#8B5CF6"
                    : n.type === "Outcome"
                    ? "#10B981"
                    : "#06B6D4"
                }
                maskColor="rgba(6, 11, 24, 0.75)"
              />
            </ReactFlow>
            <div className="absolute bottom-3 left-3 px-3 py-1.5 rounded-lg bg-navy-900/90 border border-slate-800 text-[11px] text-slate-300">
              Nodes: {flowNodes.length} • Edges: {flowEdges.length} • Drag nodes or click to inspect
            </div>
          </div>

          {/* Node Inspector Side Panel */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-navy-900 p-4 flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Info className="w-4 h-4 text-cyan-500" />
                <h3 className="text-sm font-semibold">Node Provenance Inspector</h3>
              </div>
              {selectedNode && (
                <button
                  onClick={() => setSelectedNode(null)}
                  className="text-slate-400 hover:text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {!selectedNode ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-10 text-xs text-slate-500">
                <p>Click any node in the Evidence Graph to inspect its origin, SHA-256 hash, reliability score, or policy impact.</p>
              </div>
            ) : (
              <div className="mt-4 space-y-3 text-xs overflow-y-auto">
                <div>
                  <StatusBadge value={String(selectedNode.data.nodeType || "NODE")} size="md" />
                  <h4 className="text-base font-bold text-slate-900 dark:text-white mt-2">
                    {String(selectedNode.data.label || "")}
                  </h4>
                  {Boolean(selectedNode.data.subtitle) && (
                    <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                      {String(selectedNode.data.subtitle)}
                    </p>
                  )}
                </div>

                <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                  {Object.entries(selectedNode.data)
                    .filter(([k]) => !["nodeType", "label", "subtitle", "breakdown"].includes(k))
                    .map(([k, v]) => (
                      <div key={k} className="p-2 rounded-lg bg-slate-50 dark:bg-navy-850">
                        <div className="text-[10px] uppercase tracking-wider text-slate-500">{k}</div>
                        <div className="font-mono text-[11px] break-all mt-0.5">
                          {typeof v === "object" ? JSON.stringify(v) : String(v)}
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

import { apiRequest } from "./api";
import type {
  AuditRecord,
  AuditVerification,
  ConflictItem,
  Decision,
  GraphPayload,
  Policy,
} from "../types";

export const decisionsApi = {
  analyze: (applicationId: string) =>
    apiRequest<Decision>("/decisions/analyze", {
      method: "POST",
      body: JSON.stringify({ application_id: applicationId }),
    }),
  list: (params?: {
    result?: string;
    confidence_level?: string;
    has_conflicts?: boolean;
    has_missing_info?: boolean;
    search?: string;
  }) => {
    const q = new URLSearchParams();
    if (params?.result) q.set("result", params.result);
    if (params?.confidence_level) q.set("confidence_level", params.confidence_level);
    if (params?.has_conflicts !== undefined) q.set("has_conflicts", String(params.has_conflicts));
    if (params?.has_missing_info !== undefined) q.set("has_missing_info", String(params.has_missing_info));
    if (params?.search) q.set("search", params.search);
    const qs = q.toString();
    return apiRequest<Decision[]>(`/decisions${qs ? `?${qs}` : ""}`);
  },
  get: (id: string) => apiRequest<Decision>(`/decisions/${id}`),
  getConflicts: (id: string) => apiRequest<ConflictItem[]>(`/decisions/${id}/conflicts`),
  getAudit: (id: string) => apiRequest<AuditRecord>(`/decisions/${id}/audit`),
  getGraph: (id: string) => apiRequest<GraphPayload>(`/decisions/${id}/graph`),
};

export const auditApi = {
  list: (params?: { decision_id?: string; event_type?: string }) => {
    const q = new URLSearchParams();
    if (params?.decision_id) q.set("decision_id", params.decision_id);
    if (params?.event_type) q.set("event_type", params.event_type);
    const qs = q.toString();
    return apiRequest<AuditRecord[]>(`/audit${qs ? `?${qs}` : ""}`);
  },
  verify: (auditId: string) =>
    apiRequest<AuditVerification>(`/audit/verify/${auditId}`, { method: "POST" }),
};

export const policiesApi = {
  list: () => apiRequest<Policy[]>("/policies"),
  update: (id: string, payload: Partial<Policy>) =>
    apiRequest<Policy>(`/policies/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
};

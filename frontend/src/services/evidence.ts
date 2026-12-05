import { apiRequest } from "./api";
import type { ConflictItem, EvidenceItem, VerificationStatus } from "../types";

export const evidenceApi = {
  listAll: (params?: { category?: string; verification_status?: string; include_form_claims?: boolean }) => {
    const q = new URLSearchParams();
    if (params?.category) q.set("category", params.category);
    if (params?.verification_status) q.set("verification_status", params.verification_status);
    if (params?.include_form_claims) q.set("include_form_claims", "true");
    const qs = q.toString();
    return apiRequest<EvidenceItem[]>(`/evidence${qs ? `?${qs}` : ""}`);
  },
  listForApplication: (applicationId: string) =>
    apiRequest<EvidenceItem[]>(`/applications/${applicationId}/evidence`),
  upload: (applicationId: string, category: string, sourceName: string, file: File) => {
    const fd = new FormData();
    fd.append("application_id", applicationId);
    fd.append("category", category);
    fd.append("source_name", sourceName);
    fd.append("file", file);
    return apiRequest<EvidenceItem>("/evidence/upload", {
      method: "POST",
      body: fd,
    });
  },
  verify: (evidenceId: string, verificationStatus: VerificationStatus, note?: string) =>
    apiRequest<EvidenceItem>(`/evidence/${evidenceId}/verify`, {
      method: "PATCH",
      body: JSON.stringify({ verification_status: verificationStatus, note }),
    }),
  listConflicts: (params?: { severity?: string; resolution_status?: string }) => {
    const q = new URLSearchParams();
    if (params?.severity) q.set("severity", params.severity);
    if (params?.resolution_status) q.set("resolution_status", params.resolution_status);
    const qs = q.toString();
    return apiRequest<ConflictItem[]>(`/conflicts${qs ? `?${qs}` : ""}`);
  },
  updateConflict: (conflictId: string, resolutionStatus: string) =>
    apiRequest<ConflictItem>(`/conflicts/${conflictId}`, {
      method: "PATCH",
      body: JSON.stringify({ resolution_status: resolutionStatus }),
    }),
};

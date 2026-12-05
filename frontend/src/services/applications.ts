import { apiRequest } from "./api";
import type { Application } from "../types";

export interface ApplicationCreatePayload {
  application_code?: string;
  applicant_name: string;
  requested_amount: number;
  monthly_income: number;
  employment_type: string;
  employment_duration_months: number;
  credit_score: number;
  existing_debt: number;
  previous_repayment_status: string;
  application_date?: string;
}

export const applicationsApi = {
  list: (params?: { status?: string; is_demo?: boolean }) => {
    const q = new URLSearchParams();
    if (params?.status) q.set("status", params.status);
    if (params?.is_demo !== undefined) q.set("is_demo", String(params.is_demo));
    const qs = q.toString();
    return apiRequest<Application[]>(`/applications${qs ? `?${qs}` : ""}`);
  },
  get: (id: string) => apiRequest<Application>(`/applications/${id}`),
  create: (payload: ApplicationCreatePayload) =>
    apiRequest<Application>("/applications", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
};

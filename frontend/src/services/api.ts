import { requireSupabase } from "./supabase";

export type AssistantMessage = { role: "user" | "assistant"; content: string };

export async function api(path: string, body?: unknown, method?: string) {
  const r = await fetch("/api" + path, {
    method: method || (body ? "POST" : "GET"),
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) {
    let d;
    try {
      d = await r.json();
    } catch {
      throw new Error("The server is unavailable. Please try again.");
    }
    throw new Error(
      Array.isArray(d.detail)
        ? d.detail.map((x: any) => x.msg).join(" ")
        : d.detail || "Request failed.",
    );
  }
  return r.json();
}
export async function downloadReport(
  material_id: string | undefined,
  history_id: string | undefined,
  format: string,
) {
  const client = requireSupabase();
  const { data, error } = await client.auth.getSession();
  if (error || !data.session?.access_token) throw new Error("Sign in to create a report.");
  const request = (accessToken: string) =>
    fetch("/api/reports", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ material_id, history_id, format }),
    });

  let response = await request(data.session.access_token);
  if (response.status === 401) {
    // A tab left open or suspended in the background can retain an expired
    // access token. Refresh once and retry before asking the user to sign in.
    const { data: refreshed, error: refreshError } = await client.auth.refreshSession();
    if (!refreshError && refreshed.session?.access_token) {
      response = await request(refreshed.session.access_token);
    }
  }
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    const detail = payload?.detail;
    throw new Error(
      typeof detail === "string"
        ? detail
        : Array.isArray(detail)
          ? detail.map((item: any) => item.msg).join(" ")
          : "Report could not be generated. Please try again.",
    );
  }
  const url = URL.createObjectURL(await response.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = "crystalforge-report." + format;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function askAssistant(
  messages: AssistantMessage[],
  materialId?: string,
): Promise<{ answer: string }> {
  const client = requireSupabase();
  const { data, error } = await client.auth.getSession();
  if (error || !data.session?.access_token) {
    throw new Error("Sign in to use CrystalForge Assistant.");
  }

  const request = (accessToken: string) =>
    fetch("/api/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ messages, material_id: materialId }),
    });

  let response = await request(data.session.access_token);
  if (response.status === 401) {
    const { data: refreshed, error: refreshError } = await client.auth.refreshSession();
    if (!refreshError && refreshed.session?.access_token) {
      response = await request(refreshed.session.access_token);
    }
  }
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    const detail = payload?.detail;
    throw new Error(
      typeof detail === "string"
        ? detail
        : Array.isArray(detail)
          ? detail.map((item: any) => item.msg).join(" ")
          : "The assistant could not answer right now.",
    );
  }
  return response.json();
}

export const fmt = (v: any, d = 2) =>
  v === null || v === undefined || !Number.isFinite(Number(v))
    ? "Unavailable"
    : Number(v).toLocaleString(undefined, {
        maximumFractionDigits: d,
        minimumFractionDigits: d,
      });
export const ions = ["Li", "Na", "Mg", "Ca", "Zn", "Y", "Al"];
export const systems = [
  "Triclinic",
  "Monoclinic",
  "Orthorhombic",
  "Tetragonal",
  "Trigonal",
  "Hexagonal",
  "Cubic",
];

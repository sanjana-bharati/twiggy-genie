export class ApiError extends Error { constructor(public code: string, message: string, public status: number, public details?: any) { super(message); } }

const KEY = "twiggy-token";
let token: string | null = null;
try { token = localStorage.getItem(KEY); } catch { /* storage can be blocked */ }
export const getToken = () => token;
export function setToken(t: string | null) { token = t; try { t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY); } catch { /* keep it in memory */ } }

export async function api<T = any>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { "Content-Type": "application/json" } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
  } catch { throw new ApiError("OFFLINE", "We can't reach Twiggy Genie. Check your connection and try again.", 0); }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(data?.error?.code ?? "ERROR", data?.error?.message ?? "Something went wrong. Please try again.", res.status, data?.error?.details);
  return data as T;
}
export const get = <T = any>(p: string) => api<T>("GET", p);
export const post = <T = any>(p: string, b: unknown = {}) => api<T>("POST", p, b);

export async function chatStream(message: string, conversationId: string | null, onEvent: (e: any) => void, signal: AbortSignal) {
  const res = await fetch("/api/chat", { method: "POST", signal, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ message, conversation_id: conversationId }) });
  if (!res.ok || !res.body) { const d = await res.json().catch(() => null); throw new ApiError(d?.error?.code ?? "ERROR", d?.error?.message ?? "Genie couldn't answer. Please try again.", res.status); }
  const reader = res.body.getReader(); const dec = new TextDecoder(); let buf = "";
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    buf += dec.decode(value, { stream: true }); let i: number;
    while ((i = buf.indexOf("\n\n")) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 2); if (line.startsWith("data: ")) onEvent(JSON.parse(line.slice(6))); }
  }
}

export const rs = (n: number) => `₹${n.toLocaleString("en-IN")}`;
export const allergen = (a: string) => (a === "tree_nut" ? "tree nuts" : a === "peanut" ? "peanuts" : a.replace(/_/g, " "));
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export interface Dish {
  id: string; name: string; base_name: string; image: string; about: string | null; restaurant: { id: string; name: string; cuisine: string; rating: number; is_open: boolean };
  veg_type: "veg" | "egg" | "nonveg"; jain_friendly: boolean; spice_level: number; allergens: string[] | null; allergen_info_available: boolean; price: number; prep_minutes: number; eta_minutes: number; rating: number;
  available: boolean; orderable: boolean; guardian: { allowed: boolean; reasons: { code: string; message: string; allergen?: string }[]; caution: string | null }; reason?: string;
}
export interface Restaurant { id: string; name: string; city: string; cuisine: string; description: string; rating: number; price_band: number; open_hours: string; is_open: boolean; distance_km: number; travel_minutes: number; eta_minutes: number; image: string; popular_dishes: string[]; dishes_for_you: number; dish_count: number }
export interface User { id: string; email: string | null; name: string; kind: "member" | "guest" | "eval"; diet: string; allergens: string[]; city: string; budget: number | null; spice_pref: number | null; address: string | null; lat: number | null; lng: number | null }
export interface Meta { cities: string[]; areas: Record<string, { name: string; lat: number; lng: number }[]>; cuisines: string[]; diets: string[]; allergens: string[]; tags: Record<string, string[]>; dish_types: string[]; moods: { id: string; name: string; line: string; image: string }[]; genie_mode: "gemini" | "rules"; model: string | null; high_value_threshold: number }

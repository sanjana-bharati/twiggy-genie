import type { AddressInfo } from "node:net";
import fs from "node:fs";
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-secret-only-for-tests";
process.env.GEMINI_API_KEY = "";
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "";
process.env.LOCAL_DB_PATH = "memory";

const { initDb } = await import("../src/db/index.js");
const { createApp } = await import("../src/http/app.js");
export const { config } = await import("../src/config.js");
export const db = await initDb();
const server = createApp().listen(0);
await new Promise((r) => server.once("listening", r));
export const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
export const stop = async () => { server.closeAllConnections(); server.close(); await db.close(); };

export async function api(token: string | null, method: string, path: string, body?: unknown): Promise<{ status: number; body: any }> {
  const res = await fetch(`${base}/api${path}`, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { "Content-Type": "application/json" } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}
export const evalToken = async (profile: object = {}) => (await api(null, "POST", "/eval/token", profile)).body.token as string;

/** Sends a message to Genie and returns the final message plus every event. */
export async function say(token: string, message: string, conversation_id?: string) {
  const res = await fetch(`${base}/api/chat`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ message, conversation_id }) });
  const events = (await res.text()).split("\n\n").filter(Boolean).map((l) => JSON.parse(l.slice(6)));
  const done = events.find((e) => e.type === "done");
  return { id: events.find((e) => e.type === "start")?.conversation_id as string, message: done?.message, events };
}

export const dishes: any[] = JSON.parse(fs.readFileSync("src/data/dishes.json", "utf8"));
export const restaurants: any[] = JSON.parse(fs.readFileSync("src/data/restaurants.json", "utf8"));
/** Finds a real dish straight from the dataset file, so tests do not lean on the code they check. */
export const pick = (city: string, test: (d: any) => boolean, open = true) => {
  const ids = new Set(restaurants.filter((r) => r.city === city && r.is_open === open).map((r) => r.id));
  const d = dishes.find((x) => ids.has(x.restaurant_id) && test(x));
  if (!d) throw new Error("No such dish in the dataset");
  return d;
};

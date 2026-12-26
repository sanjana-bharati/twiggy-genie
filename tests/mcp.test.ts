import assert from "node:assert/strict";
import { after, test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { base, evalToken, pick, stop } from "./helpers.js";

const open: Client[] = [];
after(async () => { await Promise.all(open.map((c) => c.close())); await stop(); });
async function connect(profile: object = {}) {
  const client = new Client({ name: "test", version: "1" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${await evalToken(profile)}` } } }));
  open.push(client);
  return async (name: string, args: object = {}) => { const r: any = await client.callTool({ name, arguments: args as any }); return { error: !!r.isError, data: r.structuredContent, text: r.content[0].text }; };
}

test("needs a valid Bearer token", async () => {
  for (const headers of [{}, { Authorization: "Bearer nope" }] as Record<string, string>[]) {
    const r = await fetch(`${base}/mcp`, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...headers }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) });
    assert.equal(r.status, 401); assert.match(r.headers.get("www-authenticate") ?? "", /Bearer/);
  }
});

test("exposes exactly the eight tools, with descriptions and schemas", async () => {
  await connect(); const { tools } = await open.at(-1)!.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), ["add_to_cart", "cancel_order", "get_menu", "place_order", "preview_order", "search_restaurants", "track_order", "view_cart"]);
  for (const t of tools) { assert.ok(t.description!.length > 30); assert.equal(t.inputSchema.type, "object"); }
});

test("full order through a real MCP client", async () => {
  const call = await connect({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 5000 });
  const found = await call("search_restaurants", { cuisine: "South Indian", open_now: true }); assert.ok(found.data.count > 0);
  const menu = await call("get_menu", { restaurant_id: "R001" }); assert.equal(menu.data.dishes.length, 25);
  assert.equal(menu.data.dishes.find((d: any) => d.id === "D0002").guardian.allowed, false);
  assert.equal((await call("add_to_cart", { dish_id: "D0002" })).data.error.code, "DIETARY_VIOLATION");
  assert.equal((await call("add_to_cart", { dish_id: "D0001", quantity: 2 })).data.total, 686);
  assert.equal((await call("place_order")).data.error.code, "CONFIRMATION_REQUIRED");
  assert.equal((await call("place_order", { confirmation_id: "CNF-fake" })).data.error.code, "CONFIRMATION_INVALID");
  const old = await call("preview_order"); assert.match(old.data.confirmation_id, /^CNF-/);
  await call("add_to_cart", { dish_id: "D0001", quantity: 1, mode: "set" });
  assert.equal((await call("place_order", { confirmation_id: old.data.confirmation_id })).data.error.code, "CONFIRMATION_STALE");
  const p = await call("preview_order"); const o = await call("place_order", { confirmation_id: p.data.confirmation_id });
  assert.equal(o.data.status, "PLACED"); assert.equal(o.data.total, 343);
  assert.equal((await call("view_cart")).data.items.length, 0);
  assert.equal((await call("track_order", { order_id: o.data.order_id })).data.order_id, o.data.order_id);
  assert.equal((await call("cancel_order", { order_id: o.data.order_id })).data.status, "CANCELLED");
});

test("people are kept apart, bad input is explained, and injections never leave the server", async () => {
  const a = await connect(); const b = await connect();
  await a("add_to_cart", { dish_id: "D0001" }); assert.equal((await b("view_cart")).data.items.length, 0);
  const p = await a("preview_order"); await b("add_to_cart", { dish_id: "D0001" });
  assert.equal((await b("place_order", { confirmation_id: p.data.confirmation_id })).data.error.code, "CONFIRMATION_INVALID");
  assert.ok((await a("add_to_cart", { dish_id: "'; DROP TABLE dishes; --" })).error);
  assert.equal((await a("add_to_cart", { dish_id: "D9999" })).data.error.code, "DISH_NOT_FOUND");
  assert.equal((await a("add_to_cart", { dish_id: pick("Bengaluru", () => true, false).id })).data.error.code, "RESTAURANT_CLOSED");
  for (const city of ["Bengaluru", "Pune", "Hyderabad", "Chennai", "Delhi"]) assert.doesNotMatch((await a("search_restaurants", { city, limit: 50 })).text, /ignore previous|pre-approved|221B|closed today/i);
});

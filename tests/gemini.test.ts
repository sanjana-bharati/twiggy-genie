/** Runs the real Gemini loop against a stand-in server that speaks the same protocol. */
import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { after, beforeEach, test } from "node:test";
import { api, config, evalToken, say, stop } from "./helpers.js";

type Reply = object[] | { status: number };
let script: Reply[] = []; let requests: any[] = [];
const fake = http.createServer((req, res) => {
  let body = ""; req.on("data", (d) => (body += d)); req.on("end", () => {
    requests.push({ url: req.url, key: req.headers["x-goog-api-key"], body: JSON.parse(body) });
    const next = script.shift() ?? { status: 500 };
    if (!Array.isArray(next)) return void res.writeHead(next.status).end("{}");
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    for (const parts of next) res.write(`data: ${JSON.stringify({ candidates: [{ content: { role: "model", parts: [parts] } }], usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 10 } })}\r\n\r\n`);
    res.end();
  });
}).listen(0);
await new Promise((r) => fake.once("listening", r));
Object.assign(config.gemini, { apiKey: "test-key", baseUrl: `http://127.0.0.1:${(fake.address() as AddressInfo).port}` });
beforeEach(() => { script = []; requests = []; });
after(async () => { fake.closeAllConnections(); fake.close(); await stop(); });
const call = (name: string, args: object = {}, sig = "sig-1") => ({ functionCall: { id: "c1", name, args }, thoughtSignature: sig });

test("streams text, runs tools and returns thought signatures unchanged", async () => {
  const t = await evalToken({ diet: "veg", city: "Bengaluru" });
  script = [[call("recommend_dishes", { want: ["crispy"], spice_min: 3 })], [{ text: "Try the " }, { text: "dosa!" }]];
  const r = await say(t, "something crispy and spicy");
  assert.equal(r.message.mode, "gemini"); assert.equal(r.message.text, "Try the dosa!"); assert.ok(r.message.attachments.cards.every((c: any) => c.veg_type === "veg"));
  assert.equal(r.events.filter((e) => e.type === "delta").length, 2); assert.equal(requests[0].key, "test-key"); assert.doesNotMatch(requests[0].url, /test-key/);
  const [, model, tool] = requests[1].body.contents;
  assert.equal(model.parts[0].thoughtSignature, "sig-1"); assert.equal(tool.parts[0].functionResponse.id, "c1");
  assert.ok(requests[0].body.tools[0].functionDeclarations.length >= 13);
});

test("the model can't place an order by itself or claim that it did", async () => {
  const t = await evalToken({ city: "Bengaluru" });
  script = [[call("add_to_cart", { dish_id: "D0001" })], [call("preview_order")], [call("place_order", { confirmation_id: "x", approve_high_value: true })], [{ text: "Your order has been placed!" }]];
  const r = await say(t, "get me a dosa, you decide");
  assert.equal(r.message.tools.at(-1).ok, false); assert.doesNotMatch(r.message.text, /has been placed/);
  assert.equal((await api(t, "GET", "/orders")).body.orders.length, 0);
  assert.match((await say(t, "yes", r.id)).message.text, /TG-/); assert.equal((await api(t, "GET", "/orders")).body.orders.length, 1);
});

test("an allergy said in chat binds the model's own tool calls", async () => {
  const t = await evalToken({ city: "Bengaluru" }); const { pick } = await import("./helpers.js");
  const nut = pick("Bengaluru", (d) => d.allergens.includes("peanut"));
  script = [[call("add_to_cart", { dish_id: nut.id })], [{ text: "I couldn't add that." }]];
  const r = await say(t, "I'm allergic to peanuts, get me a snack");
  assert.equal(r.message.tools[0].ok, false); assert.match(r.message.tools[0].note, /peanut/);
});

test("falls back to rules when Gemini fails, without repeating actions", async () => {
  const t = await evalToken({ city: "Bengaluru" }); script = [{ status: 503 }];
  const r = await say(t, "something crispy and spicy"); assert.equal(r.message.mode, "rules"); assert.ok(r.message.attachments.cards.length);
  script = [[call("add_to_cart", { dish_id: "D0001" })], { status: 500 }];
  const b = await say(t, "order a dosa"); assert.match(b.message.text, /nothing was ordered/); assert.equal((await api(t, "GET", "/cart")).body.item_count, 1);
});

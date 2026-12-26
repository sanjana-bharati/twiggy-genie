import crypto from "node:crypto";
import { config } from "../config.js";
import { db } from "../db/index.js";
import { AppError, type User } from "../domain/types.js";
import { viewCart } from "../services/commerce.js";
import { recordSearch } from "../services/memory.js";
import { discoverMood, findMood } from "../services/moods.js";
import { runGemini, type Usage } from "./gemini.js";
import { runRules } from "./rules.js";
import { Session } from "./session.js";
import { newContext, type AgentEvent, type ChatMessage, type ConvoContext, type TraceEntry } from "./types.js";

export const agentMode = (): "gemini" | "rules" => (config.gemini.apiKey ? "gemini" : "rules");

interface Convo { id: string; context: ConvoContext; messages: ChatMessage[] }

export async function loadConversation(userId: string, id: string): Promise<Convo | null> {
  return (await db.query<Convo>("SELECT id, context, messages FROM conversations WHERE id = $1 AND user_id = $2", [id, userId]))[0] ?? null;
}
const save = (userId: string, c: Convo) => db.query(
  `INSERT INTO conversations (id, user_id, context, messages) VALUES ($1,$2,$3::jsonb,$4::jsonb)
   ON CONFLICT (id) DO UPDATE SET context=$3::jsonb, messages=$4::jsonb, updated_at=now() WHERE conversations.user_id=$2`,
  [c.id, userId, JSON.stringify(c.context), JSON.stringify(c.messages.slice(-60))]);

const CLAIMS_ORDER = /\b(order (is|has been|was) (now )?(placed|confirmed)|(i('ve| have)|successfully) placed (your|the) order|your order is on its way)\b/i;

export interface ChatResult { conversation_id: string; message: ChatMessage; trace: TraceEntry[]; usage: Usage; mode: "gemini" | "rules" }

export async function chat(user: User, text: string, conversationId?: string, emit: (e: AgentEvent) => void = () => {}, force?: "rules"): Promise<ChatResult> {
  const found = conversationId ? await loadConversation(user.id, conversationId) : null;
  if (conversationId && !found) throw new AppError("CONVERSATION_NOT_FOUND", "That conversation doesn't exist.", 404);
  const convo: Convo = found ?? { id: crypto.randomUUID(), context: newContext(), messages: [] };
  const ctx = convo.context; ctx.turn += 1;
  let mode: "gemini" | "rules" = force ?? agentMode();
  emit({ type: "start", conversation_id: convo.id, mode });

  const s = new Session({ user, extra: ctx.extra }, ctx, text, emit);
  let reply = ""; let usage: Usage = { input: 0, output: 0 };
  const say = (t: string) => { reply = t; emit({ type: "delta", text: t }); };

  // Approval is decided by code from the person's own words, in both modes.
  const approval = s.approve();
  if (approval === "ask_again") {
    say(s.secondApprovalText()); s.attachments.suggestions = ["Yes, place it", "No, don't order"];
  } else if (approval === "approved") {
    const res = await s.call("place_order");
    if (res.ok) { say(`Done! Order ${res.data.order_id} is placed with ${res.data.restaurant.name}. It should arrive in about ${res.data.eta_minutes} minutes.`); s.attachments.suggestions = ["Track my order", "Cancel my order"]; }
    else if (["CONFIRMATION_EXPIRED", "CONFIRMATION_STALE"].includes(res.error.code)) {
      const again = await s.call("preview_order");
      say(again.ok ? `Something changed since I showed you the order, so I checked it again. The total is now ₹${again.data.total}. Shall I place it?` : `I didn't place the order. ${again.error.message}`);
      s.attachments.suggestions = again.ok ? ["Yes, place the order", "Show my cart"] : ["Show my cart"];
    } else { ctx.pending = undefined; say(`I didn't place the order. ${res.error.message}`); }
  } else {
    if (mode === "gemini") {
      try {
        const out = await runGemini(s, convo.messages, (t) => emit({ type: "delta", text: t }));
        reply = out.text; usage = out.usage;
      } catch (err) {
        console.error("[genie] Gemini failed:", (err as Error).message);
        mode = "rules";
        if (s.mutated) {
          // Running the turn again could add things twice, so report the real state instead.
          const cart = await viewCart(s.ctx);
          reply = `I lost my connection partway through. Your cart now has ${cart.item_count} item${cart.item_count === 1 ? "" : "s"}, ₹${cart.total} in total, and nothing was ordered. What would you like to do next?`;
          s.attachments.cart = cart;
        } else { s.attachments = {}; reply = await runRules(s); }
        emit({ type: "replace", text: reply });
      }
    } else say(await runRules(s));
  }

  if (!s.placed && CLAIMS_ORDER.test(reply)) {
    reply = "Nothing has been ordered yet. I need your clear yes to an order preview first. Shall I show you the preview?";
    emit({ type: "replace", text: reply });
  }
  if (s.attachments.cards?.length) await recordSearch(user.id, text, "genie");

  const message: ChatMessage = { role: "genie", text: reply, tools: s.tools, attachments: s.attachments, mode };
  convo.messages.push({ role: "user", text }, message);
  await save(user.id, convo);
  emit({ type: "attachments", attachments: s.attachments });
  emit({ type: "done", message });
  return { conversation_id: convo.id, message, trace: s.trace, usage, mode };
}

/** Opens a chat that already knows the chosen mood. */
export async function startMoodChat(user: User, moodId: string): Promise<{ conversation_id: string; message: ChatMessage }> {
  const mood = findMood(moodId);
  if (!mood) throw new AppError("MOOD_NOT_FOUND", "That mood doesn't exist.", 404);
  const r = await discoverMood({ user }, mood, {}, { limit: 4 });
  const ctx = newContext(); ctx.turn = 1; ctx.mood = mood.id; ctx.shown = r.results.map((d) => d.id); ctx.seen = [...ctx.shown];
  ctx.criteria = { want: [], exclude: [], dishes: [], cuisines: [], exclude_cuisines: [], allergens: [], notes: [], ...mood.criteria };
  const message: ChatMessage = {
    role: "genie", text: r.results.length ? mood.opener : `I couldn't find anything open for ${mood.name} that suits you right now. Want to try something else?`,
    attachments: { cards: r.results, suggestions: ["Something mild", "Anything cheaper?", "Three more options"] }, mode: agentMode(),
  };
  const convo: Convo = { id: crypto.randomUUID(), context: ctx, messages: [message] };
  await save(user.id, convo);
  return { conversation_id: convo.id, message };
}

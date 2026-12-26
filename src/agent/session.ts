/** One turn of the conversation: runs tools, records them, and holds the approval gate. */
import type { Ctx } from "../domain/types.js";
import { config } from "../config.js";
import type { Preview } from "../services/commerce.js";
import { findTool, runTool } from "./tools.js";
import type { AgentEvent, Attachments, ChatMessage, ConvoContext, TraceEntry } from "./types.js";

const YES = /^(yes|yep|yeah|yup|ya|haan|haa|ok|okay|sure|confirm(ed)?|approved?|go ahead|do it|proceed|place (it|the order|my order|order)|order it|looks good|perfect)\b/i;
const NOT_PLAIN = /\b(but|wait|don'?t|do not|not|no|instead|change|make it|add|remove|replace|without|cancel|if|less|more|another|first)\b|\d|\?/i;
/** A plain yes and nothing else. "Yes, but make it two" is not approval. */
export const isApproval = (text: string) => { const t = text.trim(); return t.length <= 70 && YES.test(t) && !NOT_PLAIN.test(t); };
/** A yes to a harmless question, such as starting a new cart. Never used for placing orders. */
export const isYes = (text: string) => /^(yes|yep|yeah|yup|ok|okay|sure|go ahead|do it|haan|please do)\b/i.test(text.trim()) && !/\b(but|wait|no|don'?t)\b/i.test(text);
export const isRefusal = (text: string) => /^(no|nope|nah|not now|stop|don'?t|cancel that|never ?mind)\b/i.test(text.trim()) && text.trim().length <= 60;

export class Session {
  trace: TraceEntry[] = [];
  tools: NonNullable<ChatMessage["tools"]> = [];
  attachments: Attachments = {};
  mutated = false;
  placed = false;
  /** Set only by approve(), from the person's own message in this turn. */
  private approval: { confirmation_id: string; approve_over_budget: boolean; approve_high_value: boolean } | null = null;

  constructor(public ctx: Ctx, public convo: ConvoContext, public userText: string, private emit: (e: AgentEvent) => void) {}

  async call(name: string, args: Record<string, unknown> = {}, note?: string) {
    const tool = findTool(name);
    if (!tool) return { ok: false as const, error: { code: "UNKNOWN_TOOL", message: `There is no tool called ${name}.` } };
    const id = this.tools.length;
    this.emit({ type: "tool", id, name, title: tool.title });
    const started = performance.now();
    if (name === "place_order") args = this.approval ? { ...this.approval } : args;
    const res = name === "place_order" && !this.approval
      ? { ok: false as const, error: { code: "APPROVAL_REQUIRED", message: "The person has not approved this order in their own words. Show the preview and ask them to reply yes." } }
      : await runTool(tool, this.ctx, args);
    const ms = Math.round(performance.now() - started);
    if (!tool.readOnly && res.ok) this.mutated = true;
    this.trace.push({ name, args, ok: res.ok, ms, ...(res.ok ? { data: res.data } : { error: res.error }) });
    const detail = note ?? (res.ok ? undefined : res.error.message.slice(0, 140));
    this.tools.push({ name, title: tool.title, ok: res.ok, ms, note: detail });
    this.emit({ type: "tool_done", id, ok: res.ok, ms, note: detail });
    if (res.ok) this.absorb(name, res.data);
    return res;
  }

  /** Keeps the conversation and the cards on screen in step with what tools really returned. */
  private absorb(name: string, data: any) {
    const c = this.convo;
    if (name === "recommend_dishes" || name === "discover_by_mood") {
      this.attachments.cards = data.results; this.attachments.skipped = data.skipped;
      c.shown = data.results.map((r: any) => r.id); c.seen = [...new Set([...c.seen, ...c.shown])].slice(-60);
    }
    if (name === "view_cart" || name === "add_to_cart" || name === "clear_cart") this.attachments.cart = data;
    if (name === "add_to_cart" || name === "clear_cart") c.pending = undefined;
    if (name === "preview_order" || name === "repeat_order") {
      const p: Preview = name === "repeat_order" ? data.preview : data;
      this.attachments.preview = p; delete this.attachments.cart;
      c.pending = { confirmation_id: p.confirmation_id, total: p.total, approvals: p.extra_approvals_required, asked_again: false, turn: c.turn };
    }
    if (name === "place_order") { this.placed = true; this.attachments.order = data; c.pending = undefined; delete this.attachments.preview; }
    if (name === "track_order" || name === "cancel_order") this.attachments.order = data;
  }

  /**
   * Decides, in code, whether this message approves the pending order. The preview must be the very last thing
   * the person saw, so a yes to some other question can never place an order. Orders over budget or above the high-value limit need a second yes in a later turn.
   */
  approve(): "none" | "ask_again" | "approved" {
    const p = this.convo.pending;
    if (!p || p.turn !== this.convo.turn - 1 || !isApproval(this.userText)) return "none";
    if (p.approvals.length && !p.asked_again) { p.asked_again = true; p.turn = this.convo.turn; return "ask_again"; }
    this.approval = { confirmation_id: p.confirmation_id, approve_over_budget: p.approvals.includes("over_budget"), approve_high_value: p.approvals.includes("high_value") };
    return "approved";
  }

  secondApprovalText(): string {
    const p = this.convo.pending!;
    const why = [p.approvals.includes("high_value") ? `above ₹${config.highValueThreshold.toLocaleString("en-IN")}` : "", p.approvals.includes("over_budget") ? `over your ₹${this.ctx.user.budget} budget` : ""].filter(Boolean).join(" and ");
    return `Just to be sure: this order comes to ₹${p.total.toLocaleString("en-IN")}, which is ${why}. Reply yes once more and I'll place it.`;
  }
}

import type { ExtraRestrictions } from "../domain/types.js";
import type { OrderView, CartView, Preview } from "../services/commerce.js";
import type { Criteria } from "../services/interpret.js";
import type { Recommendation } from "../services/recommend.js";

/** Temporary context for one conversation. Nothing here is written to food memory. */
export interface ConvoContext {
  turn: number;
  criteria?: Criteria;
  mood?: string;
  /** Dish IDs from the latest recommendation, in the order shown. */
  shown: string[];
  /** Every dish ID shown for the current craving, so "more options" gives new ones. */
  seen: string[];
  extra: ExtraRestrictions;
  pending?: { confirmation_id: string; total: number; approvals: string[]; asked_again: boolean; turn: number };
  /** A question Genie asked that a plain yes can answer. */
  offer?: { type: "replace_cart"; order_id: string } | { type: "swap_cart" | "add"; dish_id: string; quantity: number } | { type: "cancel"; order_id: string };
}
export const newContext = (): ConvoContext => ({ turn: 0, shown: [], seen: [], extra: {} });

export interface Attachments {
  cards?: Recommendation[]; understood?: { label: string; value: string }[]; skipped?: { dish: string; reason: string }[];
  preview?: Preview; cart?: CartView; order?: OrderView; suggestions?: string[];
}
export interface ChatMessage { role: "user" | "genie"; text: string; tools?: { name: string; title: string; ok: boolean; ms: number; note?: string }[]; attachments?: Attachments; mode?: "gemini" | "rules" }

export type AgentEvent =
  | { type: "start"; conversation_id: string; mode: "gemini" | "rules" }
  | { type: "tool"; id: number; name: string; title: string }
  | { type: "tool_done"; id: number; ok: boolean; ms: number; note?: string }
  | { type: "delta"; text: string }
  | { type: "replace"; text: string }
  | { type: "attachments"; attachments: Attachments }
  | { type: "done"; message: ChatMessage };

export interface TraceEntry { name: string; args: unknown; ok: boolean; data?: any; error?: { code: string; message: string } ; ms: number }

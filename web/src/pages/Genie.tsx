import { ArrowUp, Check, LoaderCircle, RotateCcw, ShieldCheck, TriangleAlert } from "lucide-react";
import { motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { chatStream, get, rs } from "../api";
import { useStore } from "../store";
import { DishCard, FoodImage, Mark } from "../ui";

interface Msg { role: "user" | "genie"; text: string; tools?: { id?: number; name: string; title: string; ok?: boolean; ms?: number; note?: string; running?: boolean }[]; attachments?: any; mode?: string; error?: boolean }
const saved = () => { try { return sessionStorage.getItem("twiggy-chat"); } catch { return null; } };
const save = (id: string | null) => { try { id ? sessionStorage.setItem("twiggy-chat", id) : sessionStorage.removeItem("twiggy-chat"); } catch { /* fine */ } };
const STARTERS = ["I want something crispy, cheesy and spicy", "Something comforting for a rainy evening", "Similar to pizza, with an Indian twist", "Surprise me under ₹300", "Order my usual", "Something different from my usual"];

function Preview({ p, onSend, live }: { p: any; onSend: (t: string) => void; live: boolean }) {
  return <div className="card max-w-lg overflow-hidden"><div className="border-b border-line bg-blush px-5 py-3.5"><b>Order preview</b><span className="text-mute">, {p.restaurant.name}</span></div>
    <ul className="divide-y divide-line px-5">{p.items.map((i: any) => <li key={i.dish_id} className="flex justify-between gap-4 py-3"><span>{i.quantity} × {i.name}</span><b className="tabular-nums">{rs(i.line_total)}</b></li>)}</ul>
    <dl className="space-y-1 bg-ivory px-5 py-4 text-[15px]"><div className="flex justify-between"><dt className="text-mute">Delivery</dt><dd>{p.delivery_fee ? rs(p.delivery_fee) : "Free"}</dd></div><div className="flex justify-between text-lg font-extrabold"><dt>Total</dt><dd>{rs(p.total)}</dd></div><p className="pt-2 text-sm text-mute">To {p.delivery_address}, about {p.eta_minutes} min. {p.address_is_default && <Link to="/profile#delivery" className="font-semibold text-brand underline">Set your address</Link>}</p>
      <p className="flex gap-1.5 pt-1 text-sm font-semibold text-ok"><ShieldCheck size={17} className="mt-0.5 shrink-0" aria-hidden />Every item checked against your diet and listed allergens</p>{p.allergen_note && <p className="text-sm text-mute">{p.allergen_note}</p>}</dl>
    {live && <div className="flex flex-wrap gap-2.5 border-t border-line p-4"><button className="btn btn-main" onClick={() => onSend("Yes, place the order")}>Yes, place the order</button><button className="btn btn-line" onClick={() => onSend("No, not now")}>Not now</button></div>}
  </div>;
}

function Bubble({ m, last, onSend, busy }: { m: Msg; last: boolean; onSend: (t: string) => void; busy: boolean }) {
  const a = m.attachments ?? {};
  if (m.role === "user") return <div className="ml-auto max-w-[85%] rounded-[22px] rounded-br-md bg-brand px-5 py-3 text-ivory md:max-w-[70%]">{m.text}</div>;
  return <div className="flex gap-3"><div className="hidden shrink-0 sm:block"><Mark size={36} /></div><div className="min-w-0 flex-1 space-y-4">
    {!!m.tools?.length && <ul className="flex flex-wrap gap-2" aria-label="What Genie did">{m.tools.map((t, i) => <li key={i} title={t.note} className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[13px] font-semibold ${t.running ? "bg-cream" : t.ok ? "bg-okbg text-ok" : "bg-claybg text-clay"}`}>{t.running ? <LoaderCircle size={13} className="animate-spin" /> : t.ok ? <Check size={13} /> : <TriangleAlert size={13} />}{t.title}{t.ms !== undefined && <span className="font-normal opacity-70">{t.ms} ms</span>}</li>)}</ul>}
    {!!a.understood?.length && <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-mute">{a.understood.map((u: any, i: number) => <span key={i}><b className="text-char">{u.label}:</b> {u.value}</span>)}</p>}
    {m.text ? <p className={`w-fit max-w-2xl whitespace-pre-wrap rounded-[22px] rounded-tl-md px-5 py-3.5 ${m.error ? "bg-claybg text-clay" : "border border-line bg-white"}`}>{m.text}</p> : busy && last && <p className="typing w-fit rounded-[22px] rounded-tl-md border border-line bg-white px-5 py-4" role="status" aria-label="Genie is thinking"><i /><i /><i /></p>}
    {!!a.cards?.length && !a.preview && <div className="grid gap-4 sm:grid-cols-2">{a.cards.map((d: any, i: number) => <DishCard key={d.id} dish={d} index={i} compact />)}</div>}
    {!!a.skipped?.length && !a.preview && <details className="max-w-2xl rounded-2xl bg-cream px-5 py-3 text-[15px]"><summary className="cursor-pointer font-semibold">Dietary Guardian skipped {a.skipped.length} dish{a.skipped.length > 1 ? "es" : ""}</summary><ul className="mt-2 list-disc space-y-1 pl-5 text-mute">{a.skipped.map((s: any) => <li key={s.dish}>{s.reason}</li>)}</ul></details>}
    {a.preview && <Preview p={a.preview} onSend={onSend} live={last && !busy} />}
    {a.cart?.items?.length > 0 && !a.preview && <div className="card max-w-lg p-5"><b>{a.cart.restaurant.name}</b><ul className="mt-2 space-y-1 text-[15px]">{a.cart.items.map((i: any) => <li key={i.dish_id} className="flex justify-between gap-4"><span>{i.quantity} × {i.name}</span><span>{rs(i.line_total)}</span></li>)}</ul><Link to="/cart" className="btn btn-line mt-4">Open cart</Link></div>}
    {a.order && <Link to={`/orders/${a.order.order_id}`} className="card flex max-w-lg items-center gap-4 p-4 hover:shadow-soft"><FoodImage slug={a.order.items[0].image} alt="" className="size-16 rounded-2xl !text-[0]" /><span className="flex-1"><b className="block">{a.order.order_id}</b><span className="text-sm text-mute">{a.order.restaurant.name}, {rs(a.order.total)}</span></span><span className="font-bold text-brand underline underline-offset-4">Track</span></Link>}
    {last && !busy && !!a.suggestions?.length && <div className="flex flex-wrap gap-2">{a.suggestions.filter((s: string) => !(a.preview && s === "Yes, place the order")).map((s: string) => <button key={s} className="chip" onClick={() => onSend(s)}>{s}</button>)}</div>}
  </div></div>;
}

export default function Genie() {
  const { user, meta, setCart } = useStore(); const [params, setParams] = useSearchParams(); const [msgs, setMsgs] = useState<Msg[]>([]); const [text, setText] = useState(""); const [busy, setBusy] = useState(false); const [mode, setMode] = useState(meta.genie_mode);
  const convo = useRef<string | null>(null); const end = useRef<HTMLDivElement>(null); const working = useRef(false); const input = useRef<HTMLTextAreaElement>(null); const booted = useRef(false); const abort = useRef<AbortController | null>(null);

  const send = useCallback(async (raw: string) => {
    const message = raw.trim(); if (!message || working.current) return;
    working.current = true; setBusy(true); setText(""); setMsgs((m) => [...m, { role: "user", text: message }, { role: "genie", text: "", tools: [] }]);
    const patch = (fn: (m: Msg) => Msg) => setMsgs((all) => [...all.slice(0, -1), fn(all.at(-1)!)]);
    abort.current = new AbortController();
    try {
      await chatStream(message, convo.current, (e) => {
        if (e.type === "start") { convo.current = e.conversation_id; save(e.conversation_id); }
        if (e.type === "tool") patch((m) => ({ ...m, tools: [...(m.tools ?? []), { id: e.id, name: e.name, title: e.title, running: true }] }));
        if (e.type === "tool_done") patch((m) => ({ ...m, tools: m.tools?.map((t) => (t.id === e.id ? { ...t, running: false, ok: e.ok, ms: e.ms, note: e.note } : t)) }));
        if (e.type === "delta") patch((m) => ({ ...m, text: m.text + e.text }));
        if (e.type === "replace") patch((m) => ({ ...m, text: e.text }));
        if (e.type === "done") { patch(() => e.message); if (e.message.mode) setMode(e.message.mode); }
        if (e.type === "error") { if (e.code === "CONVERSATION_NOT_FOUND") { convo.current = null; save(null); } patch((m) => ({ ...m, text: e.message, error: true })); }
      }, abort.current.signal);
      setCart(await get("/cart"));
    } catch (e) { if ((e as Error).name !== "AbortError") patch((m) => ({ ...m, text: (e as Error).message || "The connection dropped. Please try again.", error: true })); }
    finally { working.current = false; setBusy(false); }
  }, [setCart]);

  useEffect(() => {
    if (booted.current) return; booted.current = true;
    const q = params.get("q"); const c = params.get("c"); const id = q ? null : c ?? saved(); setParams({}, { replace: true });
    void (async () => {
      if (id) try { const r = await get(`/chat/${id}`); convo.current = id; save(id); setMsgs(r.messages); } catch { save(null); }
      if (q) void send(q);
    })();
  }, []); // eslint-disable-line
  // Follow the reply. When dish cards arrive, go back to the question so the answer reads from the top.
  useEffect(() => {
    if (!msgs.length) return; const last = msgs.at(-1)!; const cards = last.attachments?.cards?.length && !last.attachments.preview;
    const t = setTimeout(() => { if (cards) (document.querySelector("[data-turn]:nth-last-child(2)") ?? document.querySelector("[data-turn]"))?.scrollIntoView({ block: "start" }); else end.current?.scrollIntoView({ block: "end" }); }, 60);
    return () => clearTimeout(t);
  }, [msgs]);
  const reset = () => { abort.current?.abort(); convo.current = null; save(null); setMsgs([]); window.scrollTo({ top: 0 }); input.current?.focus(); };

  return <div className="mx-auto flex min-h-[calc(100dvh-84px)] w-full max-w-4xl flex-col px-4 md:px-6">
    <div className="flex-1 pb-6 pt-8">
      {!msgs.length ? <div className="py-6 text-center md:py-14"><div className="drift mx-auto w-fit"><Mark size={70} /></div><h1 className="mx-auto mt-6 max-w-xl text-4xl md:text-5xl">What's on Your Mind (and Your Plate)?</h1><p className="mx-auto mt-4 max-w-md text-lg text-mute">Tell us what you're in the mood for. We'll find your perfect bite.</p><div className="mx-auto mt-9 flex max-w-2xl flex-wrap justify-center gap-2.5">{STARTERS.map((s) => <button key={s} className="chip" onClick={() => send(s)}>{s}</button>)}</div></div>
        : <><h1 className="sr-only">Chat with Genie</h1><div className="space-y-7" role="log" aria-label="Conversation">{msgs.map((m, i) => <motion.div key={i} data-turn className="scroll-mt-28" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}><Bubble m={m} last={i === msgs.length - 1} busy={busy} onSend={send} /></motion.div>)}</div></>}
      <div ref={end} className="h-6 scroll-mb-36" />
    </div>
    <div className="sticky bottom-0 z-20 -mx-2 bg-gradient-to-t from-ivory via-ivory to-transparent px-2 pb-4 pt-6">
      <form onSubmit={(e) => { e.preventDefault(); void send(text); }} className="flex items-end gap-2 rounded-[24px] border-2 border-brand bg-white p-2 shadow-soft transition-shadow focus-within:ring-4 focus-within:ring-warm/50">
        <textarea ref={input} rows={1} value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(text); } }} aria-label="Message Genie" placeholder="What are you craving?" className="bare max-h-32 min-h-11 flex-1 resize-none bg-transparent px-3 py-2.5 text-[17px] leading-6 outline-none placeholder:text-mute" />
        {msgs.length > 0 && <button type="button" onClick={reset} aria-label="Start a new chat" title="Start a new chat" className="grid size-11 place-items-center rounded-2xl text-mute hover:bg-cream"><RotateCcw size={18} /></button>}
        <button disabled={busy || !text.trim()} aria-label="Send" className="grid size-11 place-items-center rounded-2xl bg-vibrant text-[#2A1A12] disabled:opacity-40"><ArrowUp size={20} /></button>
      </form>
      <p className="mt-2.5 text-center text-[13px] text-mute">{mode === "gemini" ? "Genie runs on Gemini." : "Genie is in basic mode: it understands cravings, moods, limits and cart requests, but not open conversation."} {user.allergens.length > 0 && "Your allergy rules always apply."}</p>
    </div>
  </div>;
}

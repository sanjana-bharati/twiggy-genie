import { MapPin, ShieldCheck, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, get, post, rs } from "../api";
import { useStore } from "../store";
import { Empty, FoodImage, Modal, PageHead, Spice, Stepper, VegMark } from "../ui";
import { AddressForm } from "./Profile";

export default function Cart() {
  const { cart, setCart, say, confirm, user, meta } = useStore(); const go = useNavigate(); const [p, setP] = useState<any>(null); const [busy, setBusy] = useState(false); const [ok, setOk] = useState({ over_budget: false, high_value: false }); const [left, setLeft] = useState(0); const [addr, setAddr] = useState(false);
  useEffect(() => { void get("/cart").then(setCart).catch(() => {}); }, [setCart]);
  useEffect(() => setP(null), [cart, user]);
  useEffect(() => { if (!p) return; const tick = () => { const s = Math.ceil((Date.parse(p.expires_at) - Date.now()) / 1000); setLeft(s); if (s <= 0) { setP(null); say("The preview expired. Please review your order again.", true); } }; tick(); const t = setInterval(tick, 1000); return () => clearInterval(t); }, [p, say]);
  const review = async () => { setBusy(true); setOk({ over_budget: false, high_value: false }); try { setP(await post("/orders/preview")); } catch (e) { say((e as Error).message, true); get("/cart").then(setCart).catch(() => {}); } setBusy(false); };
  const place = async () => { setBusy(true); try { const o = await post("/orders", { confirmation_id: p.confirmation_id, approve_over_budget: ok.over_budget, approve_high_value: ok.high_value }); setCart(await get("/cart")); go(`/orders/${o.order_id}`, { state: { placed: true } }); } catch (e) { say((e as Error).message, true); setP(null); setBusy(false); get("/cart").then(setCart).catch(() => {}); } };
  const clear = async () => { if (await confirm({ title: "Empty your cart?", text: "All items will be removed.", yes: "Empty cart" })) try { setCart(await api("DELETE", "/cart")); } catch (e) { say((e as Error).message, true); } };
  if (!cart.items.length) return <div className="wrap"><PageHead title="Your cart" /><Empty title="Your cart is waiting" text="Tell Genie what you're craving and fill it with something good." to="/genie" action="Ask Genie" /></div>;
  const need: string[] = p?.extra_approvals_required ?? []; const ready = need.every((n) => ok[n as keyof typeof ok]); const v = p ?? cart;
  return <div className="wrap"><PageHead title={p ? "Review your order" : "Your cart"} text={`From ${cart.restaurant.name}`} />
    <div className="grid items-start gap-7 lg:grid-cols-[1.5fr_1fr]">
      <div><ul className="card divide-y divide-line">{cart.items.map((i: any) => <li key={i.dish_id} className="flex flex-wrap items-center gap-4 p-4 md:p-5"><FoodImage slug={i.image} alt="" className="size-20 shrink-0 rounded-2xl !text-[0]" /><div className="min-w-40 flex-1"><h2 className="text-lg font-semibold">{i.name}</h2><p className="mt-1 flex items-center gap-3"><VegMark type={i.veg_type} label /><Spice level={i.spice_level} /><span className="text-sm text-mute">{rs(i.price)} each</span></p>{!i.guardian.allowed && <p className="mt-2 text-sm font-semibold text-clay">Please remove this: {i.guardian.reasons[0].message}.</p>}</div>{p ? <span className="text-mute">× {i.quantity}</span> : <Stepper id={i.dish_id} qty={i.quantity} name={i.name} />}<b className="w-20 text-right tabular-nums">{rs(i.line_total)}</b></li>)}</ul>
        {!p && <div className="mt-4 flex flex-wrap gap-3"><Link to={`/restaurants/${cart.restaurant.id}`} className="btn btn-line">Add more from {cart.restaurant.name}</Link><button className="btn text-clay" onClick={clear}>Empty cart</button></div>}</div>
      <aside className="card p-6 lg:sticky lg:top-28">
        {cart.problems.length > 0 ? <div role="alert" className="mb-5 rounded-2xl bg-claybg p-4 text-[15px] text-clay"><b className="flex items-center gap-2"><TriangleAlert size={17} aria-hidden />This order can't go in yet</b><ul className="mt-1.5 space-y-1">{cart.problems.map((x: any, i: number) => <li key={i}>{x.message}</li>)}</ul></div>
          : <p className="mb-5 flex gap-2 rounded-2xl bg-okbg p-4 text-[15px] font-semibold text-ok"><ShieldCheck size={19} className="mt-0.5 shrink-0" aria-hidden />Every item fits your diet and listed allergens</p>}
        {cart.allergen_note && <p className="mb-5 text-sm text-mute">{cart.allergen_note}</p>}
        <dl className="space-y-2"><div className="flex justify-between"><dt className="text-mute">Subtotal</dt><dd>{rs(v.subtotal)}</dd></div><div className="flex justify-between"><dt className="text-mute">Delivery</dt><dd>{v.delivery_fee ? rs(v.delivery_fee) : "Free"}</dd></div><div className="flex justify-between border-t border-line pt-3 text-xl font-extrabold"><dt>Total</dt><dd>{rs(v.total)}</dd></div></dl>
        <p className="mt-2 text-sm text-mute">Arrives in about {v.eta_minutes} min: {v.prep_minutes} to prepare, {v.travel_minutes} on the way.</p>
        {!p ? <>{cart.warnings.map((w: string) => <p key={w} className="mt-4 rounded-2xl bg-cream p-3.5 text-[15px]">{w}</p>)}<button className="btn btn-main mt-5 w-full" disabled={busy || cart.problems.length > 0} onClick={review}>Review order</button></>
          : <><div className="mt-5 flex items-start gap-2.5 border-t border-line pt-5"><MapPin size={18} className="mt-1 shrink-0 text-brand" aria-hidden /><div className="flex-1"><b>Deliver to</b><p className="text-[15px]">{p.delivery_address}</p>{p.address_is_default && <p className="text-sm text-clay">This is only a default area. Add your address so it reaches you.</p>}</div><button className="py-1 font-bold text-brand underline underline-offset-4" onClick={() => setAddr(true)}>{p.address_is_default ? "Add" : "Change"}</button></div>
            {need.includes("over_budget") && <label className="mt-4 flex gap-3 rounded-2xl bg-cream p-4 text-[15px]"><input type="checkbox" className="mt-1 size-5 shrink-0 accent-brand" checked={ok.over_budget} onChange={(e) => setOk({ ...ok, over_budget: e.target.checked })} />I'm happy to go over my {rs(p.budget)} budget for this order.</label>}
            {need.includes("high_value") && <label className="mt-3 flex gap-3 rounded-2xl bg-cream p-4 text-[15px]"><input type="checkbox" className="mt-1 size-5 shrink-0 accent-brand" checked={ok.high_value} onChange={(e) => setOk({ ...ok, high_value: e.target.checked })} />Yes, I want to place an order above {rs(meta.high_value_threshold)}.</label>}
            <button className="btn btn-main mt-5 w-full" disabled={busy || !ready} onClick={place}>Place order, {rs(p.total)}</button><button className="btn mt-1 w-full text-brand" onClick={() => setP(null)}>Back to cart</button><p className="mt-1 text-center text-sm text-mute">Price held for {Math.floor(Math.max(0, left) / 60)}:{String(Math.max(0, left) % 60).padStart(2, "0")}</p></>}
      </aside></div>
    {addr && <Modal label="Delivery address" onClose={() => setAddr(false)}><div className="p-7"><h2 className="mb-5 text-2xl">Delivery address</h2><AddressForm onSaved={() => { setAddr(false); setTimeout(review, 50); }} /></div></Modal>}
  </div>;
}

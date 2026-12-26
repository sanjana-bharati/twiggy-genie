import { Search } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, get } from "../api";
import { useLoad, useStore } from "../store";
import { DishCard, Empty, Grid, PageHead, Problem, RestaurantCard, Skeletons } from "../ui";
import { OrderRow } from "./Orders";

const TABS = ["Dishes", "Restaurants", "Searches", "Recently viewed", "Orders"] as const;
export default function Favourites() {
  const { user, favs, say, confirm } = useStore(); const go = useNavigate(); const [tab, setTab] = useState<(typeof TABS)[number]>("Dishes");
  const { data: m, error, reload } = useLoad<any>(() => get("/memory"), [user]); const orders = useLoad<any>(() => get("/orders"), [user]);
  const clear = async () => { if (!(await confirm({ title: "Clear your history?", text: "This removes your searches and recently viewed dishes. Favourites and orders stay.", yes: "Clear history" }))) return; try { await api("DELETE", "/memory/history"); say("History cleared"); reload(); } catch (e) { say((e as Error).message, true); } };
  const dishes = m?.favourites.dishes.filter((d: any) => favs.dishes.has(d.id)) ?? []; const rests = m?.favourites.restaurants.filter((r: any) => favs.restaurants.has(r.id)) ?? [];
  return <div className="wrap"><PageHead title="My Favourites" text="Everything you've saved, searched and ordered."><Link to="/profile" className="btn btn-line">Edit my taste</Link></PageHead>
    <div className="mb-8 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Show">{TABS.map((t) => <button key={t} aria-pressed={tab === t} className="chip shrink-0" onClick={() => setTab(t)}>{t}</button>)}</div>
    {error ? <Problem text={error} retry={reload} /> : !m ? <Skeletons /> : tab === "Dishes" ? (dishes.length ? <Grid>{dishes.map((d: any, i: number) => <DishCard key={d.id} dish={d} index={i} />)}</Grid> : <Empty title="No favourites yet?" text="Let's find something delicious. Tap the heart on any dish to keep it here." to="/discover" action="Find dishes" />)
      : tab === "Restaurants" ? (rests.length ? <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{rests.map((r: any) => <RestaurantCard key={r.id} r={r} />)}</div> : <Empty title="No saved restaurants" text="Tap the heart on a place you like and it will wait for you here." to="/restaurants" action="Browse restaurants" />)
      : tab === "Searches" ? (m.history.searches.length ? <><ul className="card divide-y divide-line">{m.history.searches.map((s: any, i: number) => <li key={i}><button onClick={() => go(`/genie?q=${encodeURIComponent(s.query)}`)} className="flex w-full items-center gap-4 px-5 py-4 text-left hover:bg-ivory"><Search size={17} className="shrink-0 text-mute" aria-hidden /><span className="flex-1">{s.query}</span><span className="shrink-0 text-sm text-mute">{new Date(s.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span></button></li>)}</ul><button className="btn btn-line mt-5" onClick={clear}>Clear history</button></> : <Empty title="No searches yet" text="Ask Genie for something and it will show up here." to="/genie" action="Ask Genie" />)
      : tab === "Recently viewed" ? (m.history.viewed.length ? <><Grid>{m.history.viewed.map((d: any, i: number) => <DishCard key={d.id} dish={d} index={i} />)}</Grid><button className="btn btn-line mt-6" onClick={clear}>Clear history</button></> : <Empty title="Nothing viewed yet" text="Dishes you open will be listed here." to="/discover" action="Look around" />)
      : orders.data?.orders.length ? <div className="space-y-4">{orders.data.orders.map((o: any) => <OrderRow key={o.order_id} o={o} />)}</div> : <Empty title="No orders yet" text="Your first order will appear here." to="/genie" action="Find something to eat" />}
  </div>;
}

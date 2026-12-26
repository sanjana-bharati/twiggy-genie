import { Search, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { cap, get, type Dish } from "../api";
import { useLoad, useStore } from "../store";
import { DishCard, Grid, PageHead, Problem, Skeletons } from "../ui";

const CATEGORIES = ["rice", "noodles", "bread", "gravy", "snack", "sweet", "grilled", "breakfast"];
export default function Explore() {
  const { meta, user } = useStore(); const [params, setParams] = useSearchParams(); const [q, setQ] = useState(params.get("query") ?? "");
  const val = (k: string) => params.get(k) ?? ""; const set = (k: string, v: string) => setParams((p) => { v ? p.set(k, v) : p.delete(k); if (k !== "page") p.delete("page"); return p; }, { replace: true });
  useEffect(() => { const t = setTimeout(() => q !== val("query") && set("query", q), 300); return () => clearTimeout(t); }, [q]); // eslint-disable-line
  const { data, error, loading, reload } = useLoad<{ total: number; hidden_by_guardian: number; page: number; pages: number; dishes: Dish[] }>(() => get(`/dishes?${params}`), [params.toString(), user]);
  const Sel = ({ k, label, options }: { k: string; label: string; options: [string, string][] }) => <label className="text-sm font-semibold">{label}<select className="field mt-1 !min-h-11 !py-1.5 !text-[15px] font-normal" value={val(k)} onChange={(e) => set(k, e.target.value)}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>;
  return <div className="wrap">
    <PageHead title="Discover Food" text={`Every dish on the menu in ${user.city}.`} />
    <label className="relative block"><Search size={19} className="absolute left-4 top-1/2 -translate-y-1/2 text-mute" aria-hidden /><input type="search" className="field !min-h-14 !rounded-2xl !pl-12 text-lg" placeholder="Search a dish, cuisine or restaurant" aria-label="Search dishes" value={q} onChange={(e) => setQ(e.target.value)} /></label>
    <div className="my-4 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Category">{CATEGORIES.map((c) => <button key={c} className="chip shrink-0" aria-pressed={val("tag") === c} onClick={() => set("tag", val("tag") === c ? "" : c)}>{cap(c)}</button>)}</div>
    <div className="grid grid-cols-2 gap-3 rounded-[22px] border border-line bg-white p-4 md:grid-cols-5"><Sel k="cuisine" label="Cuisine" options={[["", "All cuisines"], ...meta.cuisines.map((c) => [c, c] as [string, string])]} /><Sel k="veg_type" label="Type" options={[["", "All types"], ["veg", "Vegetarian"], ["egg", "Contains egg"], ["nonveg", "Non-vegetarian"]]} /><Sel k="max_price" label="Price" options={[["", "Any price"], ["150", "Up to ₹150"], ["250", "Up to ₹250"], ["350", "Up to ₹350"], ["500", "Up to ₹500"]]} /><Sel k="spice_max" label="Spice" options={[["", "Any spice"], ["1", "Very mild"], ["2", "Mild"], ["3", "Up to medium"]]} /><Sel k="sort" label="Sort by" options={[["", "Highest rated"], ["price_low", "Price, low to high"], ["price_high", "Price, high to low"], ["fastest", "Fastest delivery"]]} />
      <div className="col-span-full flex flex-wrap gap-x-6 gap-y-1">{[["jain", "Jain-friendly only"], ["open_now", "Open now"], ["show_blocked", "Show dishes that don't suit me"]].map(([k, l]) => <label key={k} className="flex min-h-10 items-center gap-2.5 text-sm font-semibold"><input type="checkbox" className="size-5 accent-brand" checked={val(k) === "true"} onChange={(e) => set(k, e.target.checked ? "true" : "")} />{l}</label>)}</div></div>
    <div className="my-6 flex flex-wrap items-center gap-x-5 gap-y-1 text-mute" aria-live="polite">{data && <span><b className="text-char">{data.total}</b> dishes</span>}{!!data?.hidden_by_guardian && val("show_blocked") !== "true" && <span className="inline-flex items-center gap-1.5 font-semibold text-ok"><ShieldCheck size={17} aria-hidden />{data.hidden_by_guardian} hidden to match your diet and allergies</span>}</div>
    {error ? <Problem text={error} retry={reload} /> : !data ? <Skeletons n={8} /> : data.dishes.length ? <div className={loading ? "opacity-60" : ""}><Grid>{data.dishes.map((d, i) => <DishCard key={d.id} dish={d} index={i % 6} />)}</Grid></div> : <Problem text={`No dishes match in ${user.city}. Try removing a filter.`} />}
    {data && data.pages > 1 && <nav aria-label="Pages" className="mt-10 flex items-center justify-center gap-4"><button className="btn btn-line" disabled={data.page <= 1} onClick={() => { set("page", String(data.page - 1)); scrollTo({ top: 0 }); }}>Previous</button><span className="text-mute">Page {data.page} of {data.pages}</span><button className="btn btn-line" disabled={data.page >= data.pages} onClick={() => { set("page", String(data.page + 1)); scrollTo({ top: 0 }); }}>Next</button></nav>}
  </div>;
}

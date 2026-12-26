import { ArrowLeft, Clock, MapPin, Search, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { get, type Dish, type Restaurant } from "../api";
import { useLoad, useStore } from "../store";
import { DishCard, FoodImage, Grid, HeartButton, PageHead, Problem, Rating, RestaurantCard, Skeletons } from "../ui";

export default function Restaurants() {
  const { user, meta } = useStore(); const [q, setQ] = useState(""); const [cuisine, setCuisine] = useState(""); const [open, setOpen] = useState(false);
  const { data, error, reload } = useLoad<{ restaurants: Restaurant[] }>(() => get("/restaurants"), [user]);
  const here = meta.cuisines.filter((c) => data?.restaurants.some((r) => r.cuisine === c)); const s = q.trim().toLowerCase();
  const list = data?.restaurants.filter((r) => (!cuisine || r.cuisine === cuisine) && (!open || r.is_open) && (!s || `${r.name} ${r.cuisine} ${r.popular_dishes.join(" ")}`.toLowerCase().includes(s))) ?? [];
  return <div className="wrap"><PageHead title="Restaurants" text={`Places worth tasting in ${user.city}.`} />
    <label className="relative block"><Search size={19} className="absolute left-4 top-1/2 -translate-y-1/2 text-mute" aria-hidden /><input type="search" className="field !min-h-14 !rounded-2xl !pl-12 text-lg" placeholder="Search restaurants" aria-label="Search restaurants" value={q} onChange={(e) => setQ(e.target.value)} /></label>
    <div className="my-5 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Filters"><button className="chip shrink-0" aria-pressed={open} onClick={() => setOpen(!open)}>Open now</button>{here.map((c) => <button key={c} className="chip shrink-0" aria-pressed={cuisine === c} onClick={() => setCuisine(cuisine === c ? "" : c)}>{c}</button>)}</div>
    {error ? <Problem text={error} retry={reload} /> : !data ? <Skeletons n={6} /> : list.length ? <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{list.map((r) => <RestaurantCard key={r.id} r={r} />)}</div> : <Problem text="No restaurants match. Try removing a filter." />}
  </div>;
}

export function RestaurantPage() {
  const { id } = useParams(); const { user } = useStore(); const [only, setOnly] = useState(true); const [type, setType] = useState("");
  const { data, error, reload } = useLoad<{ restaurant: any; dishes: Dish[] }>(() => get(`/restaurants/${id}`), [id, user]);
  if (error) return <div className="wrap pt-12"><Problem text={error} retry={reload} /></div>; if (!data) return <div className="wrap pt-12"><Skeletons n={8} /></div>;
  const r = data.restaurant; const types = [...new Set(data.dishes.map((d) => d.base_name))]; const blocked = data.dishes.filter((d) => !d.guardian.allowed).length;
  const list = data.dishes.filter((d) => (!only || d.guardian.allowed) && (!type || d.base_name === type)); const best = [...data.dishes].sort((a, b) => b.rating - a.rating)[0];
  return <div className="wrap pt-8"><Link to="/restaurants" className="inline-flex items-center gap-1.5 py-2 font-semibold text-brand hover:underline"><ArrowLeft size={17} />All restaurants</Link>
    <div className="relative mt-3 overflow-hidden rounded-[32px] bg-brand text-ivory"><div className="grid md:grid-cols-[1.1fr_1fr]"><div className="p-7 md:p-12"><h1 className="text-4xl md:text-6xl">{r.name}</h1><p className="mt-4 max-w-md text-ivory/95">{r.description}</p><dl className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3 text-[15px]"><span className="rounded-full bg-ivory px-3 py-1"><Rating value={r.rating} /></span><span>{r.cuisine}</span><span aria-label={`Price level ${r.price_band} of 4`}>{"₹".repeat(r.price_band)}</span><span className="inline-flex items-center gap-1.5"><MapPin size={16} aria-hidden />{r.city}, {r.distance_km} km</span><span className="inline-flex items-center gap-1.5"><Clock size={16} aria-hidden />{r.open_hours.replace("-", " to ")}</span></dl><p className={`mt-6 w-fit rounded-full px-4 py-1.5 text-sm font-bold ${r.is_open && r.delivers ? "bg-okbg text-ok" : "bg-claybg text-clay"}`}>{!r.is_open ? "Closed, not taking orders" : r.delivers ? "Open and taking orders" : `Open, but too far to deliver to ${user.city}`}</p></div><FoodImage slug={best.image} alt={best.base_name} className="h-60 w-full md:h-full" eager /></div><HeartButton type="restaurant" id={r.id} name={r.name} className="absolute right-4 top-4" /></div>
    <div className="mb-6 mt-10 flex flex-wrap items-center justify-between gap-4"><h2 className="text-3xl">Menu</h2>{blocked > 0 && <label className="flex min-h-11 items-center gap-2.5 text-sm font-semibold text-ok"><input type="checkbox" className="size-5 accent-brand" checked={only} onChange={(e) => setOnly(e.target.checked)} /><ShieldCheck size={17} aria-hidden />Hide {blocked} that don't suit me</label>}</div>
    <div className="mb-6 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Dish type">{types.map((t) => <button key={t} className="chip shrink-0" aria-pressed={type === t} onClick={() => setType(type === t ? "" : t)}>{t}</button>)}</div>
    {list.length ? <Grid>{list.map((d, i) => <DishCard key={d.id} dish={d} index={i % 6} />)}</Grid> : <Problem text="Nothing here suits your diet and allergies. Untick the box above to see the full menu and the reasons." />}
  </div>;
}

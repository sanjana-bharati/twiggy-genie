import { AlertTriangle, Bike, Heart, Minus, Plus, ShieldCheck, Star, X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { allergen, api, cap, get, rs, type Dish, type Restaurant } from "./api";
import { useLoad, useStore } from "./store";

export const Mark = ({ size = 38 }: { size?: number }) => <img src="/logo.svg" width={size} height={size} alt="" />;
export const Logo = ({ light = false }: { light?: boolean }) => (
  <span className={`flex items-center gap-2.5 ${light ? "text-ivory" : "text-brand"}`}><Mark /><span className="display text-[21px] font-semibold">Twiggy Genie</span></span>
);
export const Spark = ({ className = "" }: { className?: string }) => <svg viewBox="0 0 24 24" className={className} aria-hidden><path d="M12 0l2.700 9.300L24 12l-9.300 2.700L12 24l-2.700-9.300L0 12l9.300-2.700Z" fill="currentColor" /></svg>;
/** The twig of steam that rises from the logo's bowl. */
export const Wisp = ({ className = "" }: { className?: string }) => (
  <svg viewBox="0 0 120 220" className={`wisp ${className}`} fill="none" stroke="currentColor" strokeWidth="2.500" strokeLinecap="round" aria-hidden>
    <path pathLength="1" d="M60 216c0-34 40-42 40-78s-66-34-66-72 38-26 34-60" /><path pathLength="1" d="M97 128c8-20 18-24 22-26-1 14-8 24-22 26ZM36 78C20 74 10 64 8 52c14 2 25 10 28 26ZM66 34c10-4 20-2 26 4-10 6-20 4-26-4Z" />
  </svg>
);

const NO_PHOTO = new Set(["rasmalai", "dabeli"]);
export function FoodImage({ slug, alt, className = "", eager = false }: { slug: string; alt: string; className?: string; eager?: boolean }) {
  const [bad, setBad] = useState(false); useEffect(() => setBad(false), [slug]);
  if (bad || NO_PHOTO.has(slug)) return (
    <div role="img" aria-label={alt} className={`relative grid place-items-center overflow-hidden bg-blush text-[#8F380B] ${className}`}>
      <Wisp className="absolute -right-2 bottom-0 h-[92%] opacity-25" /><span className="display relative px-5 text-center text-xl italic">{cap(slug.replace(/-/g, " "))}</span>
    </div>
  );
  return <img src={`/food/${slug}.jpg`} alt={alt} loading={eager ? "eager" : "lazy"} decoding="async" onError={() => setBad(true)} className={`object-cover ${className}`} />;
}

const VEG = { veg: { c: "#247443", t: "Vegetarian" }, egg: { c: "#8A5A00", t: "Contains egg" }, nonveg: { c: "#A8172D", t: "Non-vegetarian" } };
export const VegMark = ({ type, label = false }: { type: Dish["veg_type"]; label?: boolean }) => (
  <span className="inline-flex shrink-0 items-center gap-1.5 text-[13px] font-semibold" style={{ color: VEG[type].c }}>
    <svg width="16" height="16" viewBox="0 0 16 16" role="img" aria-label={VEG[type].t}><rect x="1" y="1" width="14" height="14" rx="2.500" fill="#fff" stroke="currentColor" strokeWidth="1.800" />{type === "nonveg" ? <path d="M8 4.200 12 11.400H4Z" fill="currentColor" /> : <circle cx="8" cy="8" r="3.500" fill="currentColor" />}</svg>
    {label && VEG[type].t}
  </span>
);
export const Spice = ({ level, label = false }: { level: number; label?: boolean }) => (
  <span className="inline-flex items-center gap-1.5 text-[13px] text-mute" title={`Spice ${level} of 5`}>
    <span className="flex gap-[3px]" role="img" aria-label={`Spice level ${level} of 5`}>{[1, 2, 3, 4, 5].map((i) => <i key={i} className={`w-[5px] rounded-full ${i <= level ? "bg-clay" : "bg-line"}`} style={{ height: 11 }} />)}</span>
    {label && (level === 0 ? "No heat" : level <= 2 ? "Mild" : level === 3 ? "Medium" : "Hot")}
  </span>
);
export const Rating = ({ value }: { value: number }) => <span className="inline-flex items-center gap-1 text-sm font-bold text-brand"><Star size={14} className="fill-gold text-gold" aria-hidden />{value.toFixed(1)}</span>;
const Tag = ({ children, tone = "leaf" }: { children: ReactNode; tone?: "leaf" | "clay" | "cream" | "ok" }) => <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12.5px] font-semibold ${{ leaf: "bg-blush text-[#8F380B]", ok: "bg-okbg text-ok", clay: "bg-claybg text-clay", cream: "bg-cream text-char" }[tone]}`}>{children}</span>;

export function DietTags({ dish }: { dish: Dish }) {
  const { user } = useStore();
  return <>
    {dish.jain_friendly && <Tag tone="ok">Jain-friendly</Tag>}
    {!dish.allergen_info_available ? <Tag tone="clay"><AlertTriangle size={12} aria-hidden />Allergen information unavailable</Tag>
      : dish.allergens!.length > 0 && <Tag tone={dish.allergens!.some((a) => user.allergens.includes(a)) ? "clay" : "cream"}>Has {dish.allergens!.map(allergen).join(", ")}</Tag>}
  </>;
}

export function HeartButton({ type, id, name, className = "" }: { type: "dish" | "restaurant"; id: string; name: string; className?: string }) {
  const { favs, toggleFav } = useStore(); const on = favs[type === "dish" ? "dishes" : "restaurants"].has(id);
  return <button aria-pressed={on} aria-label={on ? `Remove ${name} from favourites` : `Save ${name} to favourites`} onClick={(e) => { e.preventDefault(); e.stopPropagation(); void toggleFav(type, id); }} className={`glass grid size-11 place-items-center rounded-full text-brand transition hover:bg-white ${className}`}><Heart size={19} className={on ? "fill-clay text-clay" : ""} /></button>;
}

export function Stepper({ id, qty, name }: { id: string; qty: number; name: string }) {
  const { setQty } = useStore(); const [busy, setBusy] = useState(false);
  const go = async (n: number) => { setBusy(true); await setQty(id, n); setBusy(false); };
  return <span className="inline-flex h-11 items-center rounded-full bg-vibrant text-[#2A1A12]" role="group" aria-label={`Quantity of ${name}`}>
    <button disabled={busy} onClick={() => go(qty - 1)} aria-label={qty === 1 ? `Remove ${name}` : `One less ${name}`} className="grid h-11 w-10 place-items-center"><Minus size={16} /></button>
    <span className="min-w-5 text-center text-sm font-bold tabular-nums" aria-live="polite">{qty}</span>
    <button disabled={busy || qty >= 50} onClick={() => go(qty + 1)} aria-label={`One more ${name}`} className="grid h-11 w-10 place-items-center"><Plus size={16} /></button>
  </span>;
}
export function AddButton({ dish, wide = false }: { dish: Dish; wide?: boolean }) {
  const { cart, addDish } = useStore(); const [busy, setBusy] = useState(false);
  const qty = cart?.items.find((i: any) => i.dish_id === dish.id)?.quantity ?? 0;
  if (qty) return <Stepper id={dish.id} qty={qty} name={dish.name} />;
  if (!dish.orderable) return <span className="text-sm font-semibold text-mute">{!dish.guardian.allowed ? "Not for you" : !dish.restaurant.is_open ? "Closed" : "Unavailable"}</span>;
  return <button disabled={busy} onClick={async (e) => { e.stopPropagation(); setBusy(true); await addDish(dish); setBusy(false); }} aria-label={`Add ${dish.name} to cart`} className={`btn btn-main !min-h-11 !px-5 ${wide ? "w-full" : ""}`}><Plus size={16} aria-hidden />Add</button>;
}

export function DishCard({ dish, index = 0, compact = false }: { dish: Dish; index?: number; compact?: boolean }) {
  const { openDish } = useStore(); const still = useReducedMotion(); const blocked = !dish.guardian.allowed;
  return (
    <motion.article initial={still ? false : { opacity: 0, y: 14 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-20px" }} transition={{ duration: .4, delay: Math.min(index, 5) * .05 }} className="card group relative flex h-full flex-col overflow-hidden transition-shadow duration-300 hover:shadow-lift">
      <div className={`relative overflow-hidden ${compact ? "aspect-[16/9]" : "aspect-[4/3]"}`}>
        <FoodImage slug={dish.image} alt={dish.base_name} className={`size-full transition-transform duration-700 group-hover:scale-[1.05] ${blocked || !dish.restaurant.is_open ? "opacity-60 grayscale-[.6]" : ""}`} />
        <HeartButton type="dish" id={dish.id} name={dish.name} className="absolute right-3 top-3 z-10" />
        {!dish.restaurant.is_open && <span className="absolute bottom-3 left-3 rounded-full bg-char px-3 py-1 text-xs font-bold text-ivory">Closed now</span>}
      </div>
      <div className="flex flex-1 flex-col gap-2.5 p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-[19px] font-semibold"><button onClick={() => openDish(dish.id)} className="text-left after:absolute after:inset-0 after:content-['']">{dish.name}</button></h3><Rating value={dish.rating} />
        </div>
        <p className="-mt-1.5 text-sm text-mute">{dish.restaurant.name}, {dish.restaurant.cuisine}</p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5"><VegMark type={dish.veg_type} label /><Spice level={dish.spice_level} /><span className="inline-flex items-center gap-1 text-[13px] text-mute" title={`${dish.prep_minutes} min to prepare`}><Bike size={14} aria-hidden />{dish.eta_minutes} min</span></div>
        <div className="flex flex-wrap gap-1.5"><DietTags dish={dish} /></div>
        {blocked ? <p className="rounded-xl bg-claybg px-3 py-2 text-[13.5px] text-clay">Skipped because {dish.guardian.reasons[0].message}.</p>
          : dish.reason && <p className="flex gap-2 text-[13.5px] leading-snug text-mute"><Spark className="mt-1 size-3 shrink-0 text-gold" />{dish.reason}</p>}
        <div className="relative z-10 mt-auto flex items-center justify-between pt-1.5"><span className="text-lg font-extrabold tabular-nums">{rs(dish.price)}</span><AddButton dish={dish} /></div>
      </div>
    </motion.article>
  );
}

export function RestaurantCard({ r }: { r: Restaurant }) {
  return (
    <Link to={`/restaurants/${r.id}`} className="card group relative flex h-full flex-col overflow-hidden transition-shadow duration-300 hover:shadow-lift">
      <div className="relative aspect-[16/10] overflow-hidden"><FoodImage slug={r.image} alt={`${r.popular_dishes[0]}, served at ${r.name}`} className={`size-full transition-transform duration-700 group-hover:scale-[1.05] ${r.is_open ? "" : "opacity-60 grayscale"}`} />
        <HeartButton type="restaurant" id={r.id} name={r.name} className="absolute right-3 top-3" />
        <span className={`absolute bottom-3 left-3 rounded-full px-3 py-1 text-xs font-bold ${r.is_open ? "bg-okbg text-ok" : "bg-char text-ivory"}`}>{r.is_open ? `Open, ${r.eta_minutes} min` : "Closed now"}</span></div>
      <div className="flex flex-1 flex-col gap-1.5 p-5">
        <div className="flex items-start justify-between gap-3"><h3 className="text-xl font-semibold">{r.name}</h3><Rating value={r.rating} /></div>
        <p className="text-sm text-mute">{r.cuisine} <span aria-label={`Price level ${r.price_band} of 4`} className="ml-2 font-bold text-brand">{"₹".repeat(r.price_band)}</span></p>
        <p className="text-sm text-mute">{r.city}, {r.distance_km} km away</p>
        <p className="mt-1 text-sm">{r.popular_dishes.join(", ")}</p>
        {r.dishes_for_you < r.dish_count && <p className="mt-auto flex items-center gap-1.5 pt-2 text-[13px] font-semibold text-ok"><ShieldCheck size={15} aria-hidden />{r.dishes_for_you} of {r.dish_count} dishes suit you</p>}
      </div>
    </Link>
  );
}

export const Grid = ({ children, small = false }: { children: ReactNode; small?: boolean }) => <div className={`grid gap-5 sm:grid-cols-2 ${small ? "xl:grid-cols-2" : "lg:grid-cols-3 xl:grid-cols-4"}`}>{children}</div>;
export const Skeletons = ({ n = 4, h = 360 }: { n?: number; h?: number }) => <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" role="status" aria-label="Loading">{Array.from({ length: n }, (_, i) => <div key={i} className="skeleton" style={{ height: h }} />)}</div>;
export const Problem = ({ text, retry }: { text: string; retry?: () => void }) => <div className="card flex flex-col items-center gap-4 p-10 text-center"><p>{text}</p>{retry && <button className="btn btn-line" onClick={retry}>Try again</button>}</div>;
export const Empty = ({ title, text, to, action }: { title: string; text: string; to?: string; action?: string }) => (
  <div className="relative overflow-hidden rounded-[28px] bg-cream px-6 py-14 text-center"><Wisp className="absolute -bottom-4 right-6 h-48 text-warm" /><h2 className="relative text-2xl">{title}</h2><p className="relative mx-auto mt-2 max-w-md text-mute">{text}</p>{to && <Link to={to} className="btn btn-main relative mt-6">{action}</Link>}</div>
);
export const PageHead = ({ title, text, children }: { title: string; text?: string; children?: ReactNode }) => <header className="mb-8 flex flex-wrap items-end justify-between gap-5 pt-10 md:pt-14"><div className="max-w-2xl"><h1 className="text-[2.3rem] md:text-5xl">{title}</h1>{text && <p className="mt-3 text-lg text-mute">{text}</p>}</div>{children}</header>;

/** Native dialog: focus is trapped, Escape closes it and focus returns afterwards. */
export function Modal({ onClose, label, children, wide = false }: { onClose: () => void; label: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!; const back = document.activeElement as HTMLElement | null; d.showModal(); document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = ""; d.close(); back?.focus?.(); }; }, []);
  return <dialog ref={ref} aria-label={label} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => e.target === ref.current && onClose()} className={`m-auto max-h-[92dvh] w-[calc(100%-24px)] ${wide ? "max-w-4xl" : "max-w-md"} overflow-y-auto rounded-[28px] bg-ivory p-0 text-char shadow-lift backdrop:bg-char/45 backdrop:backdrop-blur-sm`}>{children}</dialog>;
}

export function Overlays() {
  const { toast, ask, dishId, openDish } = useStore();
  return <>
    {dishId && <DishModal key={dishId} id={dishId} onClose={() => openDish(null)} />}
    {ask && <Modal label={ask.title} onClose={() => ask.done(false)}><div className="p-7"><h2 className="text-2xl">{ask.title}</h2><p className="mt-3 text-mute">{ask.text}</p><div className="mt-6 flex flex-wrap gap-3"><button className="btn btn-main" onClick={() => ask.done(true)}>{ask.yes}</button><button className="btn btn-line" onClick={() => ask.done(false)}>{ask.no ?? "Go back"}</button></div></div></Modal>}
    <div aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-6 z-[70] flex justify-center"><AnimatePresence>{toast && <motion.p key={toast.id} initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }} className={`max-w-lg rounded-2xl px-5 py-3.5 text-[15px] font-semibold shadow-lift ${toast.bad ? "bg-claybg text-clay" : "border border-ok/25 bg-okbg text-ok"}`}>{toast.text}</motion.p>}</AnimatePresence></div>
  </>;
}

function DishModal({ id, onClose }: { id: string; onClose: () => void }) {
  const { openDish, say } = useStore(); const { data, error, reload } = useLoad<{ dish: Dish; similar: Dish[] }>(() => get(`/dishes/${id}`), [id]); const [liked, setLiked] = useState<boolean | null>(null);
  const d = data?.dish;
  const rate = async (v: boolean) => { const next = liked === v ? null : v; try { await api("PUT", `/memory/feedback/${id}`, { liked: next }); setLiked(next); say(next === null ? "Feedback removed" : next ? "Genie will suggest more like this" : "Genie will suggest this less"); } catch (e) { say((e as Error).message, true); } };
  return <Modal label={d?.name ?? "Dish"} onClose={onClose} wide>
    <button onClick={onClose} aria-label="Close" className="glass absolute right-4 top-4 z-10 grid size-11 place-items-center rounded-full"><X size={20} /></button>
    {error ? <Problem text={error} retry={reload} /> : !d ? <div className="skeleton m-5 h-96" /> : <div className="grid md:grid-cols-2">
      <FoodImage slug={d.image} alt={d.base_name} className="aspect-[4/3] size-full md:aspect-auto md:min-h-full" eager />
      <div className="flex flex-col gap-4 p-6 md:p-8">
        <div className="pr-10"><h2 className="text-3xl">{d.name}</h2><p className="mt-1.5 text-mute">From <Link onClick={onClose} to={`/restaurants/${d.restaurant.id}`} className="font-semibold text-brand underline underline-offset-4">{d.restaurant.name}</Link>, {d.restaurant.cuisine}</p></div>
        {d.about && <p>{d.about}. <span className="text-sm text-mute">This is how the dish is usually made; the restaurant's own recipe may differ.</span></p>}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2"><VegMark type={d.veg_type} label /><Spice level={d.spice_level} label /><Rating value={d.rating} /></div>
        <div className="flex flex-wrap gap-1.5"><DietTags dish={d} />{d.allergen_info_available && !d.allergens!.length && <Tag tone="cream">No allergens listed</Tag>}</div>
        <p className="text-sm text-mute">{d.prep_minutes} min to prepare, about {d.eta_minutes} min to reach you.</p>
        {!d.guardian.allowed && <div className="rounded-2xl bg-claybg p-4 text-[15px] text-clay"><b>This one isn't for you.</b> {cap(d.guardian.reasons.map((r) => r.message).join("; "))}.</div>}
        {d.guardian.allowed && d.guardian.caution && <p className="rounded-2xl bg-cream p-4 text-sm">{d.guardian.caution}</p>}
        <div className="flex items-center justify-between gap-4 border-t border-line pt-4"><span className="text-2xl font-extrabold">{rs(d.price)}</span><div className="flex items-center gap-2"><HeartButton type="dish" id={d.id} name={d.name} className="border-line" /><AddButton dish={d} /></div></div>
        <div className="flex flex-wrap items-center gap-2 text-sm text-mute"><span className="mr-1">Tried it?</span><button className="chip" aria-pressed={liked === true} onClick={() => rate(true)}>Liked it</button><button className="chip" aria-pressed={liked === false} onClick={() => rate(false)}>Not for me</button></div>
      </div>
      {data!.similar.length > 0 && <div className="border-t border-line p-6 md:col-span-2 md:p-8"><h3 className="text-xl">{d.guardian.allowed ? "In the same spirit" : "Try these instead"}</h3><div className="mt-4 grid gap-3 sm:grid-cols-3">{data!.similar.map((s) => <button key={s.id} onClick={() => openDish(s.id)} className="flex items-center gap-3 rounded-2xl border border-line bg-white p-2.5 text-left transition hover:border-brand"><FoodImage slug={s.image} alt="" className="size-16 shrink-0 rounded-xl !text-[0px]" /><span className="text-sm"><b className="block leading-snug">{s.name}</b><span className="text-mute">{rs(s.price)}, {s.eta_minutes} min</span></span></button>)}</div></div>}
    </div>}
  </Modal>;
}

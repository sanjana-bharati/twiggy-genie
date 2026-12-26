import { ArrowRight, MapPin, Search } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { get, rs, type Dish, type Restaurant } from "../api";
import { useLoad, useStore } from "../store";
import { DishCard, FoodImage, Grid, Problem, RestaurantCard, Skeletons, Spark, Wisp } from "../ui";

const IDEAS = ["Something spicy and cheesy", "Comfort food under ₹200", "A sweet treat for today", "Authentic North Indian food", "Healthy meals near me"];
const Head = ({ title, text, to, link }: { title: string; text?: string; to?: string; link?: string }) => <div className="mb-8 flex flex-wrap items-end justify-between gap-4"><div><h2 className="text-3xl md:text-[2.6rem]">{title}</h2>{text && <p className="mt-2.5 max-w-xl text-mute">{text}</p>}</div>{to && <Link to={to} className="inline-flex items-center gap-1.5 py-2 font-bold text-brand hover:underline">{link}<ArrowRight size={17} /></Link>}</div>;

export function MoodArches({ selected, onPick }: { selected?: string; onPick: (id: string) => void }) {
  const { meta } = useStore(); const still = useReducedMotion();
  return <div className="grid grid-cols-2 items-start gap-x-4 gap-y-7 sm:grid-cols-4 lg:grid-cols-8 lg:gap-x-3.5">{meta.moods.map((m, i) => (
    <motion.button key={m.id} aria-pressed={selected === m.id} onClick={() => onPick(m.id)} initial={still ? false : { opacity: 0, y: 22 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: i * .045, duration: .45 }} className="group rounded-2xl text-center">
      <span className={`block transition-transform duration-500 group-hover:-translate-y-1.5 ${selected && selected !== m.id ? "opacity-55" : ""}`}><span className={`arch block p-[5px] transition-colors ${selected === m.id ? "bg-brand" : "bg-gold/45 group-hover:bg-gold"}`}><span className="arch block aspect-[3/4.3] overflow-hidden bg-cream"><FoodImage slug={m.image} alt="" className="size-full transition-transform duration-700 group-hover:scale-110" /></span></span></span>
      <span className={`display mt-3 block text-[17px] font-semibold leading-tight ${selected === m.id ? "text-brand underline decoration-gold decoration-2 underline-offset-4" : ""}`}>{m.name}</span><span className="mt-1 block text-[13px] leading-snug text-mute">{m.line}</span>
    </motion.button>))}</div>;
}

export default function Home() {
  const { user } = useStore(); const go = useNavigate(); const [q, setQ] = useState(""); const still = useReducedMotion();
  const { data, error, reload } = useLoad<{ trending: Dish[]; restaurants: Restaurant[]; for_you: Dish[] | null; usual: any }>(() => get("/home"), [user]);
  const ask = (text: string) => text.trim() && go(`/genie?q=${encodeURIComponent(text.trim())}`);
  return <>
    <section className="wrap grid items-center gap-10 pb-16 pt-10 lg:grid-cols-[1.12fr_.88fr] lg:pb-20 lg:pt-12">
      <div>
        <Link to="/profile#delivery" className="mb-6 inline-flex items-center gap-1.5 py-1 text-sm font-semibold text-brand hover:underline"><MapPin size={16} aria-hidden />Delivering in {user.city}</Link>
        <h1 className="text-[3.1rem] text-brand sm:text-6xl xl:text-[5.2rem]">Make a Wish.<br /><em className="font-normal">Find Your Dish.</em></h1>
        <p className="mt-6 max-w-lg text-lg text-mute">Tell Twiggy what you're craving, and let a little magic lead you to your next favourite bite.</p>
        <form role="search" onSubmit={(e) => { e.preventDefault(); ask(q); }} className="mt-8 flex max-w-xl items-center gap-2 rounded-[22px] border-2 border-brand bg-white p-2 shadow-soft transition-shadow focus-within:ring-4 focus-within:ring-warm/50">
          <Spark className="ml-3 size-4 shrink-0 text-gold" /><input value={q} onChange={(e) => setQ(e.target.value)} maxLength={300} aria-label="What are you craving today?" placeholder="What are you craving today?" className="bare min-w-0 flex-1 bg-transparent px-1.5 py-2.5 text-[17px] outline-none placeholder:text-mute" />
          <button className="btn btn-main !rounded-2xl max-sm:!px-4" aria-label="Find my dish"><Search size={18} aria-hidden /><span className="max-sm:hidden">Find my dish</span></button>
        </form>
        <div className="mt-5 flex max-w-xl flex-wrap gap-2">{IDEAS.map((i) => <button key={i} onClick={() => ask(i)} className="chip">{i}</button>)}</div>
      </div>
      <div className="relative mx-auto w-full max-w-[430px]">
        <Wisp className="absolute -left-14 -top-4 hidden h-72 text-warm md:block" />
        <motion.div initial={still ? false : { opacity: 0, y: 26 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .8, ease: [.2, .7, .2, 1] }} className="arch bg-gold/60 p-[7px]"><div className="arch aspect-[4/5] overflow-hidden"><FoodImage slug="hero-curries" alt="Bowls of Indian curry with rice" className="size-full" eager /></div></motion.div>
        <Spark className="drift absolute right-3 top-10 size-8 text-gold" /><Spark className="drift absolute right-14 top-2 size-4 text-warm [animation-delay:-3s]" />
        <div className="glass drift absolute -bottom-5 -left-2 flex items-center gap-3 rounded-2xl p-2.5 pr-5 shadow-lift [animation-duration:9s] sm:-left-12"><FoodImage slug="masala-dosa" alt="" className="size-14 rounded-xl" /><p className="text-sm leading-snug"><b>"Crispy, not too spicy"</b><br /><span className="text-mute">Masala Dosa</span></p></div>
      </div>
    </section>

    <section className="bg-cream py-16 md:py-20" aria-labelledby="mood"><div className="wrap"><div className="mb-10 max-w-xl"><h2 id="mood" className="text-4xl md:text-5xl">What's Your Food Mood?</h2><p className="mt-3 text-mute">No dish name needed. Pick a feeling and Genie finds what's cooking.</p></div><MoodArches onPick={(id) => go(`/moods?mood=${id}`)} /></div></section>

    <div className="wrap flex flex-col gap-20 pt-20">
      {error ? <Problem text={error} retry={reload} /> : !data ? <Skeletons n={4} /> : <>
        {data.usual && <section><Head title="Your Usual Favourites" /><div className="card flex flex-wrap items-center gap-5 p-5 md:p-6"><div className="flex -space-x-4">{data.usual.order.items.slice(0, 3).map((i: any) => <FoodImage key={i.dish_id} slug={i.image} alt="" className="size-20 rounded-full border-4 border-white !text-[0]" />)}</div><div className="min-w-52 flex-1"><p className="display text-xl font-semibold">{data.usual.order.items.map((i: any) => `${i.quantity} × ${i.name}`).join(", ")}</p><p className="text-mute">{data.usual.order.restaurant.name}. {data.usual.times > 1 ? `Ordered ${data.usual.times} times` : "Your last order"}, {rs(data.usual.order.total)} then.</p></div><button className="btn btn-main" onClick={() => ask("Order my usual")}>Order it again</button></div></section>}
        {data.for_you && data.for_you.length > 0 ? <section><Head title="Made for Your Taste" text="Chosen from what you've saved, liked and ordered." to="/profile" link="Edit your taste" /><Grid>{data.for_you.map((d, i) => <DishCard key={d.id} dish={d} index={i} />)}</Grid></section>
          : !data.for_you && <section className="relative overflow-hidden rounded-[32px] bg-brand px-7 py-12 text-ivory md:px-14"><Wisp className="absolute -bottom-6 right-8 h-60 text-warm/40" /><h2 className="relative max-w-lg text-3xl md:text-4xl">Teach Genie your taste</h2><p className="relative mt-3 max-w-md text-ivory/95">Set your diet, allergies and favourite cuisines once. Every suggestion after that is made for you.</p><Link to="/profile" className="btn relative mt-7 bg-ivory text-brand hover:bg-white">Set my preferences</Link></section>}
        <section><Head title="Cravings Everyone's Talking About" text={`The highest-rated dishes in ${user.city} right now that suit you.`} to="/discover" link="See all dishes" />{data.trending.length ? <Grid>{data.trending.map((d, i) => <DishCard key={d.id} dish={d} index={i} />)}</Grid> : <Problem text="Nothing open fits your diet, allergies and budget right now. Try raising your budget in your profile." />}</section>
        <section><Head title="Discover Places Worth Tasting" to="/restaurants" link="See all restaurants" /><div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{data.restaurants.map((r) => <RestaurantCard key={r.id} r={r} />)}</div></section>
      </>}
      <section><Head title="How the magic works" /><ol className="grid gap-4 md:grid-cols-3">{[["Tell Twiggy what you're craving", "A flavour, a feeling, a budget. Say it the way you'd say it to a friend."], ["Genie understands your taste and preferences", "It checks every dish against your diet and allergies before you see it."], ["Discover dishes you'll love", "Real dishes from real menus, with a reason for each. You always confirm before an order goes in."]].map(([h, t], i) => <li key={h} className="border-t-2 border-brand pt-5 md:pr-8"><span className="display text-4xl italic text-bronze">{i + 1}</span><h3 className="mt-3 text-xl font-semibold">{h}</h3><p className="mt-2 text-mute">{t}</p></li>)}</ol></section>
    </div>
  </>;
}

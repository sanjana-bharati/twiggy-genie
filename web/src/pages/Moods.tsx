import { MessageCircle, Shuffle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { post, type Dish } from "../api";
import { useLoad, useStore } from "../store";
import { DishCard, Grid, PageHead, Problem, Skeletons } from "../ui";
import { MoodArches } from "./Home";

export default function Moods() {
  const { meta, user, say } = useStore(); const [params, setParams] = useSearchParams(); const go = useNavigate(); const id = params.get("mood"); const mood = meta.moods.find((m) => m.id === id);
  const [f, setF] = useState({ max_total: "", cuisine: "", diet: "", spice_max: "", include_closed: false }); const results = useRef<HTMLDivElement>(null); const [busy, setBusy] = useState(false);
  const { data, error, loading, reload } = useLoad<{ results: Dish[]; relaxed: string[] } | null>(() => (mood ? post(`/moods/${mood.id}/discover`, { ...(f.max_total ? { max_total: Number(f.max_total) } : {}), ...(f.cuisine ? { cuisines: [f.cuisine] } : {}), ...(f.diet ? { diet: f.diet } : {}), ...(f.spice_max ? { spice_max: Number(f.spice_max) } : {}), include_closed: f.include_closed }) : Promise.resolve(null)), [id, f, user]);
  useEffect(() => { if (id) results.current?.scrollIntoView({ block: "start" }); }, [id]);
  const chat = async () => { setBusy(true); try { const r = await post(`/moods/${id}/chat`); go(`/genie?c=${r.conversation_id}`); } catch (e) { say((e as Error).message, true); setBusy(false); } };
  const Sel = ({ k, label, options }: { k: "max_total" | "cuisine" | "diet" | "spice_max"; label: string; options: [string, string][] }) => <label className="text-sm font-semibold">{label}<select className="field mt-1 !min-h-11 !py-1.5 !text-[15px] font-normal" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>;
  return <>
    <div className="bg-cream pb-14 -mt-20 pt-20"><div className="wrap"><PageHead title="What's Your Food Mood?" text="Pick a feeling. Genie turns it into real dishes that suit you." /><MoodArches selected={id ?? undefined} onPick={(m) => setParams({ mood: m })} /></div></div>
    <div ref={results} className="wrap scroll-mt-24 pt-12">{mood ? <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4"><div><h2 className="text-4xl">{mood.name}</h2><p className="mt-1.5 text-mute">{mood.line}</p></div><div className="flex flex-wrap gap-3">{mood.id === "surprise" && <button className="btn btn-line" onClick={reload}><Shuffle size={17} />Shuffle</button>}<button disabled={busy} className="btn btn-main" onClick={chat}><MessageCircle size={17} />Continue with Genie</button></div></div>
      <div className="mb-8 grid grid-cols-2 items-end gap-3 rounded-[22px] border border-line bg-white p-4 md:grid-cols-5">
        <Sel k="max_total" label="Budget" options={[["", "Any price"], ["150", "Up to ₹150"], ["250", "Up to ₹250"], ["400", "Up to ₹400"]]} /><Sel k="cuisine" label="Cuisine" options={[["", "Any cuisine"], ...meta.cuisines.map((c) => [c, c] as [string, string])]} />
        <Sel k="diet" label="Diet" options={[["", "My diet"], ["veg", "Vegetarian only"], ["jain", "Jain only"]]} /><Sel k="spice_max" label="Spice" options={[["", "Any spice"], ["1", "Very mild"], ["2", "Mild"], ["3", "Up to medium"]]} />
        <label className="col-span-2 flex min-h-11 items-center gap-2.5 text-sm font-semibold md:col-span-1"><input type="checkbox" className="size-5 accent-brand" checked={!f.include_closed} onChange={(e) => setF({ ...f, include_closed: !e.target.checked })} />Open now only</label>
      </div>
      {error ? <Problem text={error} retry={reload} /> : loading && !data ? <Skeletons n={8} /> : data?.results.length ? <div className={loading ? "opacity-60 transition-opacity" : "transition-opacity"}>{data.relaxed.length > 0 && <p className="mb-5 rounded-2xl bg-cream px-5 py-3.5">Nothing matched every filter, so these skip: {data.relaxed.filter(Boolean).join(", ")}. Your diet, allergies and budget still apply.</p>}<Grid>{data.results.map((d, i) => <DishCard key={d.id} dish={d} index={i} />)}</Grid></div> : <Problem text="Nothing in this mood fits your filters, diet and allergies right now. Try a wider budget or another cuisine." />}
    </> : <p className="py-8 text-center text-lg text-mute">Choose a mood above to see what's cooking in {user.city}.</p>}</div>
  </>;
}

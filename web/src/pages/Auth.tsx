import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { post } from "../api";
import { useStore } from "../store";
import { FoodImage } from "../ui";

export default function Auth({ mode }: { mode: "login" | "signup" }) {
  const { signIn, say } = useStore(); const go = useNavigate(); const [f, setF] = useState({ name: "", email: "", password: "" }); const [error, setError] = useState(""); const [busy, setBusy] = useState(false); const up = mode === "signup";
  const submit = async (e: React.FormEvent) => { e.preventDefault(); setError(""); setBusy(true); try { await signIn(await post(up ? "/auth/register" : "/auth/login", up ? f : { email: f.email, password: f.password })); say(up ? "Welcome to Twiggy Genie" : "Welcome back"); go(up ? "/profile" : "/"); } catch (x) { setError((x as Error).message.replace(/^\w+: /, "")); setBusy(false); } };
  const on = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return <div className="wrap grid items-center gap-12 pt-12 md:grid-cols-2 md:pt-16">
    <div className="mx-auto hidden w-full max-w-sm md:block"><div className="arch bg-gold/60 p-[6px]"><div className="arch aspect-[4/5] overflow-hidden"><FoodImage slug={up ? "hyderabadi-chicken-biryani" : "masala-dosa"} alt="" className="size-full" eager /></div></div></div>
    <form onSubmit={submit} className="w-full max-w-md" noValidate={false}><p className="display text-lg italic text-bronze">Make a Wish. Find Your Dish.</p><h1 className="mt-2 text-4xl md:text-5xl">{up ? "Create your account" : "Welcome back"}</h1><p className="mt-3 text-mute">{up ? "Your cart, favourites and taste so far come with you." : "Log in to pick up where you left off."}</p>
      <div className="mt-7 space-y-4">{up && <label className="block font-semibold">Name<input required maxLength={80} autoComplete="name" className="field mt-1.5 font-normal" value={f.name} onChange={on("name")} /></label>}<label className="block font-semibold">Email<input required type="email" autoComplete="email" className="field mt-1.5 font-normal" value={f.email} onChange={on("email")} /></label><label className="block font-semibold">Password<input required type="password" minLength={up ? 8 : 1} maxLength={72} autoComplete={up ? "new-password" : "current-password"} className="field mt-1.5 font-normal" value={f.password} onChange={on("password")} />{up && <span className="mt-1.5 block text-sm font-normal text-mute">At least 8 characters.</span>}</label></div>
      {error && <p role="alert" className="mt-4 rounded-2xl bg-claybg px-4 py-3 text-clay">{error}</p>}<button disabled={busy} className="btn btn-main mt-6 w-full">{up ? "Create account" : "Log in"}</button><p className="mt-5 text-mute">{up ? "Already have an account?" : "New here?"} <Link className="font-bold text-brand underline underline-offset-4" to={up ? "/login" : "/signup"}>{up ? "Log in" : "Create an account"}</Link></p></form>
  </div>;
}

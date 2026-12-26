import { Menu, ShoppingBag, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { Link, NavLink, Route, Routes, useLocation } from "react-router-dom";
import { useStore } from "./store";
import { Empty, Logo, Overlays, Spark } from "./ui";
import Auth from "./pages/Auth";
import Cart from "./pages/Cart";
import Explore from "./pages/Explore";
import Favourites from "./pages/Favourites";
import Genie from "./pages/Genie";
import Home from "./pages/Home";
import Moods from "./pages/Moods";
import Orders, { OrderPage } from "./pages/Orders";
import Profile from "./pages/Profile";
import Restaurants, { RestaurantPage } from "./pages/Restaurants";

const LINKS = [["/", "Home"], ["/discover", "Discover Food"], ["/moods", "Food Moods"], ["/restaurants", "Restaurants"], ["/favourites", "My Favourites"], ["/profile", "Profile"]] as const;
const TITLES: Record<string, string> = { "/discover": "Discover Food", "/moods": "Food Moods", "/restaurants": "Restaurants", "/favourites": "My Favourites", "/profile": "Profile", "/genie": "Ask Genie", "/cart": "Your cart", "/orders": "Your orders", "/login": "Log in", "/signup": "Create an account" };

function Nav() {
  const { cart, user } = useStore(); const [open, setOpen] = useState(false); const { pathname } = useLocation(); const n = cart.item_count;
  useEffect(() => setOpen(false), [pathname]);
  return (
    <div className="sticky top-3 z-40 px-3 md:px-6">
      <nav aria-label="Main" className="glass mx-auto flex max-w-[1240px] items-center gap-2 rounded-[26px] py-2 pl-4 pr-2 shadow-soft">
        <Link to="/" aria-label="Twiggy Genie, home" className="mr-auto rounded-xl"><Logo /></Link>
        <ul className="hidden items-center xl:flex">{LINKS.map(([to, label]) => <li key={to}><NavLink to={to} end={to === "/"} className={({ isActive }) => `relative block rounded-full px-3.5 py-2.5 text-[14.5px] font-semibold transition-colors hover:text-brand ${isActive ? "text-[#8F380B]" : "text-mute"}`}>{({ isActive }) => <>{isActive && <motion.span layoutId="nav" className="absolute inset-0 rounded-full bg-blush" transition={{ type: "spring", duration: .45, bounce: .15 }} />}<span className="relative">{label}</span></>}</NavLink></li>)}</ul>
        <Link to="/genie" className="btn btn-main !min-h-11 !px-4 max-sm:w-11 max-sm:!px-0" aria-label="Ask Genie"><Spark className="size-3.5" /><span className="max-sm:hidden">Ask Genie</span></Link>
        <Link to="/cart" aria-label={`Cart, ${n} item${n === 1 ? "" : "s"}`} className="relative grid size-11 place-items-center rounded-full text-brand hover:bg-blush"><ShoppingBag size={21} />{n > 0 && <span className="absolute right-0 top-0 grid h-5 min-w-5 place-items-center rounded-full bg-brand px-1 text-[11px] font-bold text-white">{n}</span>}</Link>
        <button className="grid size-11 place-items-center rounded-full text-brand hover:bg-blush xl:hidden" aria-expanded={open} aria-controls="menu" aria-label={open ? "Close menu" : "Open menu"} onClick={() => setOpen(!open)}>{open ? <X /> : <Menu />}</button>
      </nav>
      <AnimatePresence>{open && <motion.ul id="menu" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="absolute inset-x-3 top-[72px] rounded-[26px] border border-line bg-ivory p-3 shadow-lift md:inset-x-6 xl:hidden">
        {[...LINKS, ["/orders", "Your orders"] as const, ...(user.kind === "guest" ? [["/login", "Log in"] as const] : [])].map(([to, label]) => <li key={to}><NavLink to={to} end={to === "/"} className={({ isActive }) => `block rounded-2xl px-4 py-3 font-semibold ${isActive ? "bg-blush text-[#8F380B]" : ""}`}>{label}</NavLink></li>)}
      </motion.ul>}</AnimatePresence>
    </div>
  );
}

const Footer = () => (
  <footer className="mt-24 bg-brand text-ivory"><div className="wrap grid gap-10 py-16 md:grid-cols-[1.6fr_1fr_1fr]">
    <div><Logo light /><p className="display mt-6 text-3xl">Make a Wish. Find Your Dish.</p><p className="mt-4 max-w-sm text-ivory/95">Tell Genie what you're craving. It finds real dishes near you, keeps to your diet and allergies, and remembers what you love.</p></div>
    {[["Find food", [["/discover", "Discover Food"], ["/moods", "Food Moods"], ["/restaurants", "Restaurants"], ["/genie", "Ask Genie"]]], ["Your account", [["/favourites", "My Favourites"], ["/orders", "Your orders"], ["/cart", "Cart"], ["/profile", "Profile"]]]].map(([h, links]) => <nav key={h as string} aria-label={h as string}><h2 className="!font-sans text-sm !font-bold text-ivory">{h as string}</h2><ul className="mt-3">{(links as string[][]).map(([to, l]) => <li key={to}><Link to={to} className="inline-block py-1.5 text-ivory/95 hover:text-white hover:underline">{l}</Link></li>)}</ul></nav>)}
  </div><p className="wrap border-t border-white/15 py-6 text-sm text-ivory/95">© 2026 Twiggy Genie. Hackathon demo: restaurants are sample data and no real food is delivered. Photos from Unsplash.</p></footer>
);

export default function App() {
  const { pathname } = useLocation(); const chat = pathname === "/genie";
  useEffect(() => { window.scrollTo({ top: 0, behavior: "instant" }); const t = TITLES[pathname] ?? (pathname.startsWith("/restaurants/") ? "Restaurant" : pathname.startsWith("/orders/") ? "Track order" : ""); document.title = t ? `${t} | Twiggy Genie` : "Twiggy Genie | Make a Wish. Find Your Dish."; }, [pathname]);
  return <>
    <a href="#main" className="btn btn-main fixed left-4 top-4 z-[80] -translate-y-24 focus:translate-y-0">Skip to content</a>
    <svg width="0" height="0" className="absolute" aria-hidden><clipPath id="ogee" clipPathUnits="objectBoundingBox"><path d="M0,.965 V.36 C0,.17 .33,.17 .5,0 C.67,.17 1,.17 1,.36 V.965 Q1,1 .95,1 H.05 Q0,1 0,.965Z" /></clipPath></svg>
    <Nav />
    <motion.main id="main" key={pathname} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: .28 }} className={chat ? "" : "min-h-[70vh]"}>
      <Routes>
        <Route path="/" element={<Home />} /><Route path="/genie" element={<Genie />} /><Route path="/discover" element={<Explore />} /><Route path="/moods" element={<Moods />} />
        <Route path="/restaurants" element={<Restaurants />} /><Route path="/restaurants/:id" element={<RestaurantPage />} /><Route path="/favourites" element={<Favourites />} /><Route path="/profile" element={<Profile />} />
        <Route path="/cart" element={<Cart />} /><Route path="/orders" element={<Orders />} /><Route path="/orders/:id" element={<OrderPage />} /><Route path="/login" element={<Auth mode="login" />} /><Route path="/signup" element={<Auth mode="signup" />} />
        <Route path="*" element={<div className="wrap pt-16"><Empty title="This page isn't on the menu" text="The link may be old or mistyped." to="/" action="Go home" /></div>} />
      </Routes>
    </motion.main>
    {!chat && <Footer />}
    <Overlays />
  </>;
}

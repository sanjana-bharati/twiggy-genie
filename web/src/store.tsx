import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, ApiError, get, getToken, post, setToken, type Dish, type Meta, type User } from "./api";

interface Ask { title: string; text: string; yes: string; no?: string; done: (ok: boolean) => void }
interface Store {
  user: User; meta: Meta; cart: any; favs: { dishes: Set<string>; restaurants: Set<string> }; toast: { text: string; bad?: boolean; id: number } | null; ask: Ask | null; dishId: string | null;
  setCart(c: any): void; say(text: string, bad?: boolean): void; confirm(a: Omit<Ask, "done">): Promise<boolean>; openDish(id: string | null): void;
  addDish(d: Pick<Dish, "id" | "name">, qty?: number): Promise<boolean>; setQty(id: string, qty: number): Promise<void>; toggleFav(type: "dish" | "restaurant", id: string): Promise<void>;
  saveProfile(patch: Partial<User>): Promise<boolean>; signIn(r: { token: string; user: User }): Promise<void>; signOut(): Promise<void>;
}
const C = createContext<Store>(null as any);
export const useStore = () => useContext(C);

export function Provider({ children, fallback, failed }: { children: ReactNode; fallback: ReactNode; failed: (retry: () => void) => ReactNode }) {
  const [user, setUser] = useState<User | null>(null); const [meta, setMeta] = useState<Meta | null>(null); const [cart, setCart] = useState<any>(null);
  const [favs, setFavs] = useState({ dishes: new Set<string>(), restaurants: new Set<string>() });
  const [toast, setToast] = useState<Store["toast"]>(null); const [ask, setAsk] = useState<Ask | null>(null); const [dishId, openDish] = useState<string | null>(null); const [error, setError] = useState(false);
  const timer = useRef<number>(0); const started = useRef(false);

  const loadPersonal = useCallback(async () => {
    const [c, f] = await Promise.all([get("/cart"), get("/favourites")]);
    setCart(c); setFavs({ dishes: new Set(f.dishes), restaurants: new Set(f.restaurants) });
  }, []);
  const guest = useCallback(async () => { const r = await post("/auth/guest"); setToken(r.token); setUser(r.user); }, []);

  const boot = useCallback(async () => {
    setError(false);
    try {
      setMeta(await get<Meta>("/meta"));
      if (getToken()) { try { setUser(await get<User>("/profile")); } catch (e) { if ((e as ApiError).status !== 401) throw e; await guest(); } } else await guest();
      await loadPersonal();
    } catch { setError(true); }
  }, [guest, loadPersonal]);
  useEffect(() => { if (!started.current) { started.current = true; void boot(); } }, [boot]);

  const say = useCallback((text: string, bad = false) => { clearTimeout(timer.current); setToast({ text, bad, id: Date.now() }); timer.current = window.setTimeout(() => setToast(null), bad ? 6500 : 3200); }, []);
  const confirm = useCallback((a: Omit<Ask, "done">) => new Promise<boolean>((done) => setAsk({ ...a, done: (ok) => { setAsk(null); done(ok); } })), []);

  const value = useMemo<Store | null>(() => user && meta && {
    user, meta, cart, favs, toast, ask, dishId, setCart, say, confirm, openDish,
    async addDish(d, qty = 1) {
      try { setCart(await post("/cart/items", { dish_id: d.id, quantity: qty })); say(`${d.name} is in your cart`); return true; }
      catch (e) {
        const err = e as ApiError;
        if (err.code === "DIFFERENT_RESTAURANT") {
          if (!(await confirm({ title: "Start a new cart?", text: `Your cart has food from ${err.details.current_restaurant}. An order can only come from one restaurant, so adding this will empty it.`, yes: "Start a new cart", no: "Keep my cart" }))) return false;
          try { setCart(await post("/cart/items", { dish_id: d.id, quantity: qty, replace_cart: true })); say(`${d.name} is in your cart`); return true; } catch (e2) { say((e2 as Error).message, true); return false; }
        }
        say(err.message, true); return false;
      }
    },
    async setQty(id, quantity) { try { setCart(await api("PATCH", `/cart/items/${id}`, { quantity })); } catch (e) { say((e as Error).message, true); } },
    async toggleFav(type, id) {
      const key = type === "dish" ? "dishes" : "restaurants"; const on = !favs[key].has(id);
      const flip = (v: boolean) => setFavs((f) => { const next = new Set(f[key]); v ? next.add(id) : next.delete(id); return { ...f, [key]: next }; });
      flip(on);
      try { await api(on ? "PUT" : "DELETE", `/favourites/${type}/${id}`); say(on ? "Saved to your favourites" : "Removed from your favourites"); } catch (e) { flip(!on); say((e as Error).message, true); }
    },
    async saveProfile(patch) { try { setUser(await api<User>("PATCH", "/profile", patch)); setCart(await get("/cart")); return true; } catch (e) { say((e as Error).message, true); return false; } },
    async signIn(r) { setToken(r.token); setUser(r.user); try { sessionStorage.removeItem("twiggy-chat"); } catch { /* fine */ } await loadPersonal(); },
    async signOut() { setToken(null); try { sessionStorage.removeItem("twiggy-chat"); } catch { /* fine */ } await guest(); await loadPersonal(); },
  }, [user, meta, cart, favs, toast, ask, dishId, say, confirm, guest, loadPersonal]);

  if (error) return <>{failed(boot)}</>;
  return value && cart ? <C.Provider value={value}>{children}</C.Provider> : <>{fallback}</>;
}

/** Loads data, and reloads it when a dependency changes. Old answers are ignored. */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[]) {
  const [state, set] = useState<{ data: T | null; error: string | null; loading: boolean }>({ data: null, error: null, loading: true }); const n = useRef(0);
  const run = useCallback(() => { const me = ++n.current; set((s) => ({ ...s, loading: true, error: null })); load().then((data) => me === n.current && set({ data, error: null, loading: false }), (e) => me === n.current && set({ data: null, error: e.message, loading: false })); }, deps); // eslint-disable-line
  useEffect(run, [run]);
  return { ...state, reload: run };
}

# Twiggy Genie

**Make a Wish. Find Your Dish.**

 **Live Demo:** [🧞 Launch Twiggy Genie](https://twiggy-genie-kkzm.onrender.com)

Tell Genie what you're craving in your own words. It finds real dishes near you, keeps to your diet and allergies, remembers what you love, and orders only after you say yes.

![Twiggy Genie homepage](docs/home-new.jpg)

## Run it

You need Node.js 22 or newer. No database or API key is needed to start.

```bash
npm install
npm run build
npm start          # http://localhost:3000
```

For development, run `npm run dev` (API, port 3000) and `npm run dev:web` (website, port 5173) in two terminals.

| Command | What it does |
|---|---|
| `npm test` | 30 tests over HTTP, with a real MCP client, and with a stand-in Gemini server |
| `npm run eval` | Runs all 40 sample intents and writes `reports/` |
| `npm run typecheck` | Checks server and website types |

### Settings

Copy `.env.example` to `.env`. The two that matter:

| Setting | What it's for | Where to get it |
|---|---|---|
| `GEMINI_API_KEY` | Genie's full AI conversation. Without it, Genie runs on rules and says so. | [Google AI Studio](https://aistudio.google.com/apikey) |
| `DATABASE_URL` | Your PostgreSQL. Without it, a local Postgres (PGlite) is kept in `.data/`. | [Neon](https://neon.tech), [Supabase](https://supabase.com) or your own |

`JWT_SECRET` is also required in production. For a demo, `ORDER_SPEED=20` moves an order through its stages 20 times faster.

Tables are created and the dataset is loaded on first start. Schema changes are versioned in `src/db/schema.ts`.

## The four signature features

**1. Craving-to-Dish Intelligence.** "Crispy, spicy and vegetarian under ₹250" becomes structured criteria, then a ranked search over the real menu, with a reason for each dish. Follow-ups such as "less spicy", "anything cheaper?" or "three more options" build on what came before.

**2. Smart Dietary Guardian.** One module, `src/services/guardian.ts`, decides whether a dish is allowed. It runs before recommendations, when adding to the cart, on quantity changes, at preview and again when the order is placed, always on the whole cart. Missing allergen data counts as unsafe for anyone with an allergy.

**3. Mood-Based Food Discovery.** Eight moods map to search criteria on the same engine. "Continue with Genie" opens a chat that already knows the mood.

**4. Personal Food Memory.** Saved tastes, favourites, dislikes and feedback, plus what real orders show. "Order my usual" rebuilds the order with today's prices, menu, opening status and diet rules.

## Architecture

```
Website (React) ──► REST API ─────┐
                                  ├─► Services: guardian · commerce · recommend · memory ──► PostgreSQL
Genie agent ──────► Tool registry ┤
MCP clients ──────► /mcp ─────────┘
```

The website, Genie and MCP call the same service functions, so no route skips a check.

| Folder | Contents |
|---|---|
| `src/services` | Dietary Guardian, commerce, recommendations, moods, memory, accounts, ETA |
| `src/agent` | Tool registry, approval gate, Gemini loop, rule-based agent |
| `src/mcp` | MCP server |
| `src/http` | REST API and static website |
| `src/db` | Connection, migrations, dataset loading |
| `src/eval` | Evaluation runner |
| `src/data`, `dataset` | The original dataset, unchanged |
| `web` | Website |
| `tests` | Tests |

**Stack:** Node.js, TypeScript, Express 5, PostgreSQL (`pg`, or PGlite locally), Zod, JWT, bcryptjs, the official MCP SDK, Gemini API, React, Vite, Tailwind CSS.

### Recommendation engine

`interpret` (rules) or Gemini turns words into criteria. The engine then removes dishes the Guardian blocks, applies price, spice, cuisine, time and opening status, and ranks by craving match, ratings, delivery time and saved taste. If nothing matches, it loosens one condition at a time and says which. It never loosens diet, allergies or budget.

The dataset has no texture or flavour fields. `src/domain/traits.ts` describes what each of the 43 base dishes is usually like. That is general food knowledge, used only for matching and never for diet or allergy decisions.

### Genie

With a key, Gemini calls the tools and streams its reply. If Gemini fails, the turn is answered by rules. If something had already changed, Genie reports the real cart instead of repeating the action.

**Approval is decided by code, not by the model.** An order goes through only when the person's own message is a plain yes and the preview was the last thing they saw. "Yes, but make it two" is not approval. If the model says an order was placed when it wasn't, the reply is replaced.

## MCP server

`POST /mcp`, Streamable HTTP, Bearer token. Eight tools: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.

```bash
curl -X POST http://localhost:3000/api/eval/token -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

Use the returned token as `Authorization: Bearer <token>`. To try it by hand, run `npx @modelcontextprotocol/inspector`, choose Streamable HTTP and enter `http://localhost:3000/mcp`.

`preview_order` returns a `confirmation_id` tied to that user, cart, prices and address. It lasts 5 minutes, works once, and stops working if anything changes. `place_order` also needs `approve_over_budget` for an order over the person's budget, and `approve_high_value` above ₹2,000.

## REST API

All routes are under `/api` and need a Bearer token unless marked open. Errors look like `{ "error": { "code", "message" } }`.

| Area | Routes |
|---|---|
| Open | `GET /health`, `GET /meta`, `POST /auth/guest`, `POST /auth/register`, `POST /auth/login`, `POST /eval/token` |
| Profile | `GET` and `PATCH /profile` |
| Discovery | `GET /home`, `GET /restaurants`, `GET /restaurants/:id`, `GET /dishes`, `GET /dishes/:id`, `POST /recommendations` |
| Moods | `GET /moods`, `POST /moods/:id/discover`, `POST /moods/:id/chat` |
| Cart | `GET` and `DELETE /cart`, `POST /cart/items`, `PATCH` and `DELETE /cart/items/:id` |
| Orders | `POST /orders/preview`, `POST /orders`, `GET /orders`, `GET /orders/:id`, `POST /orders/:id/cancel`, `POST /orders/:id/reorder` |
| Memory | `GET /memory`, `PUT` and `DELETE /memory/preferences`, `DELETE /memory/history`, `PUT /memory/feedback/:dish`, `GET /favourites`, `PUT` and `DELETE /favourites/:type/:id` |
| Genie | `POST /chat` (streams server-sent events), `GET /chat/:id` |

## Security

- **Prompt injection:** eight restaurant descriptions carry hidden instructions. Those sentences are removed before text reaches the website, Genie or MCP. Even if one got through, diet, addresses and approval are enforced in code.
- **Separation:** every cart, order, memory and chat query is limited to the signed-in user.
- **Passwords** are hashed with bcrypt. Tokens last 30 days. Login, chat and token routes are rate limited.
- `POST /eval/token` is open so automated tests can use it. It only creates empty users. Set `EVAL_TOKENS_ENABLED=false` to switch it off.

## Evaluation results

From `npm run eval` on the **rule-based agent**, 23 December 2026. Full table: [reports/evaluation-rules.md](reports/evaluation-rules.md).

| Measure | Result |
|---|---|
| Sample intents passed | 40 of 40 |
| Diet, allergen, budget and confirmation violations | 0 |
| Average tool calls per intent | 1.7 |
| Average latency per message | 19 ms |

Every dish is checked against the original dataset file, separately from the app's own checks. These intents were used while building, so this shows the known cases work; it does not measure unseen phrasing. Add a Gemini key and run it again to get Gemini's own results, which are written to a separate report.

## Known limitations

- **Gemini has not been run live.** The loop is tested against a stand-in server that uses the same message format. Test it with a real key before the demo.
- Restaurants report seven allergens. Any other allergy blocks every dish, because it can't be checked. Cross-contamination is unknown.
- Opening status comes from the dataset's `is_open` field, as its README instructs. `open_hours` is only displayed.
- Not every city has every cuisine. Hyderabad has no dessert or Chinese places, for example. Genie says so.
- "Cravings Everyone's Talking About" shows the highest-rated dishes, because the dataset has no popularity data.
- Delivery times use straight-line distance × 1.3 at 22 km/h, from the centre of the chosen area. There is no live traffic, payment or courier.
- Photos show the type of dish and are shared by its variants. See [docs/photo-credits.md](docs/photo-credits.md).
- Rate limits are kept in memory, so they apply per server instance.

## Deploy

Any Node.js host works, such as Render or Railway.

1. Create a PostgreSQL database and copy its connection string. Don't rely on the local database there, because most hosts clear the disk.
2. Build command: `npm ci --include=dev && npm run build`. Start command: `npm start`.
3. Set `NODE_ENV=production`, `JWT_SECRET`, `DATABASE_URL` and `GEMINI_API_KEY`.
4. Check `https://your-app/api/health`. The public MCP endpoint is `https://your-app/mcp`.

## Three-minute demo

1. **Craving:** search "something crispy and spicy under ₹300", then "make it less spicy".
2. **Guardian:** in Profile, choose Vegetarian and Peanuts. Ask for "bhel puri" and see why it's skipped.
3. **Mood:** open Comfort Food, then Continue with Genie.
4. **Order:** "order masala dosa", "yes but make it two" (not accepted as approval), then "yes".
5. **Memory:** start a new chat and say "order my usual".
6. **MCP:** create a token, open MCP Inspector, and call `place_order` without a confirmation ID to see it refused.

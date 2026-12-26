import { agentMode } from "./agent/index.js";
import { config } from "./config.js";
import { initDb } from "./db/index.js";
import { createApp } from "./http/app.js";

const db = await initDb();
const server = createApp().listen(config.port, () => {
  console.log(`Twiggy Genie is running at http://localhost:${config.port}`);
  console.log(`  MCP endpoint  http://localhost:${config.port}/mcp`);
  console.log(`  Database      ${db.kind === "postgres" ? "PostgreSQL" : "local Postgres in .data/ (set DATABASE_URL to use your own)"}`);
  console.log(`  Genie         ${agentMode() === "gemini" ? `Gemini (${config.gemini.model})` : "rule-based fallback (set GEMINI_API_KEY for Gemini)"}`);
});
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => { server.close(() => void db.close().then(() => process.exit(0))); setTimeout(() => process.exit(0), 3000).unref(); });

import dotenv from "dotenv";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Project root. Works from both src/ (tsx) and dist/ (compiled). */
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

dotenv.config({ path: path.join(ROOT, ".env"), quiet: true });

const env = process.env;

function num(name: string, fallback: number): number {
  const raw = env[name];
  if (raw === undefined || raw.trim() === "") return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) throw new Error(`${name} must be a non-negative number, got "${raw}"`);
  return value;
}

function jwtSecret(): string {
  if (env.JWT_SECRET) return env.JWT_SECRET;
  if (env.NODE_ENV === "production") throw new Error("JWT_SECRET is required when NODE_ENV=production");
  // Development: generate once and keep it, so logins survive a restart.
  const file = path.join(ROOT, ".data", "jwt-secret");
  if (fs.existsSync(file)) return fs.readFileSync(file, "utf8");
  const secret = crypto.randomBytes(48).toString("hex");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, secret, { mode: 0o600 });
  return secret;
}

export const config = {
  port: num("PORT", 3000),
  production: env.NODE_ENV === "production",
  databaseUrl: env.DATABASE_URL || "",
  /** "memory" keeps nothing on disk; used by tests and the evaluation. */
  localDbPath: env.LOCAL_DB_PATH || path.join(ROOT, ".data", "pg"),
  jwtSecret: jwtSecret(),
  gemini: {
    apiKey: env.GEMINI_API_KEY || "",
    model: env.GEMINI_MODEL || "gemini-3.8-flash",
    baseUrl: env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com/v1beta",
    inputPrice: num("GEMINI_INPUT_PRICE", 0),
    outputPrice: num("GEMINI_OUTPUT_PRICE", 0),
    timeoutMs: num("GEMINI_TIMEOUT_MS", 30000),
  },
  corsOrigins: (env.CORS_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean),
  confirmationTtlSeconds: num("CONFIRMATION_TTL_SECONDS", 300),
  highValueThreshold: num("HIGH_VALUE_THRESHOLD", 2000),
  deliveryFee: Math.round(num("DELIVERY_FEE", 0)),
  travelSpeedKmph: num("TRAVEL_SPEED_KMPH", 22) || 22,
  maxDeliveryKm: num("MAX_DELIVERY_KM", 40),
  orderSpeed: num("ORDER_SPEED", 1) || 1,
  evalTokensEnabled: (env.EVAL_TOKENS_ENABLED ?? "true") !== "false",
};

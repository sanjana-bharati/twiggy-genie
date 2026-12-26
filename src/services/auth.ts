import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { config } from "../config.js";
import { db } from "../db/index.js";
import { AREAS } from "../domain/areas.js";
import { AppError, CITIES, DIETS, type User } from "../domain/types.js";
import { normaliseAllergens } from "./guardian.js";

const allergens = z.array(z.string().trim().min(1).max(40)).max(20).transform(normaliseAllergens);
export const profileSchema = z.object({
  name: z.string().trim().min(1).max(80), diet: z.enum(DIETS), allergens, city: z.enum(CITIES),
  budget: z.number().int().min(1).max(100000).nullable(), spice_pref: z.number().int().min(0).max(5).nullable(),
  address: z.string().trim().max(300).nullable(), lat: z.number().min(-90).max(90).nullable(), lng: z.number().min(-180).max(180).nullable(),
});
export const registerSchema = z.object({ email: z.email().max(200).transform((e) => e.toLowerCase()), password: z.string().min(8, "Use at least 8 characters").max(72), name: z.string().trim().min(1).max(80) })
  .extend(profileSchema.omit({ name: true }).partial().shape);
export const loginSchema = z.object({ email: z.email().transform((e) => e.toLowerCase()), password: z.string().min(1).max(200) });
export const evalSchema = z.object({ diet: z.enum(DIETS).default("nonveg"), allergens: allergens.default([]), city: z.enum(CITIES).default("Bengaluru"), budget: z.number().positive().nullish() });

const COLS = "id, email, name, kind, diet, allergens, city, budget, spice_pref, address, lat, lng";

export const signToken = (userId: string) => jwt.sign({}, config.jwtSecret, { subject: userId, expiresIn: "30d", algorithm: "HS256" });

export async function userFromToken(header?: string): Promise<User | null> {
  const token = header?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) return null;
  try {
    const { sub } = jwt.verify(token, config.jwtSecret, { algorithms: ["HS256"] }) as { sub?: string };
    return sub ? await getUser(sub) : null;
  } catch (err) {
    if (err instanceof jwt.JsonWebTokenError) return null;
    throw err;
  }
}

export async function getUser(id: string): Promise<User | null> {
  return (await db.query<User>(`SELECT ${COLS} FROM users WHERE id = $1`, [id]))[0] ?? null;
}

type NewUser = Partial<Omit<User, "id">> & { kind: User["kind"]; password_hash?: string | null };
async function insertUser(u: NewUser): Promise<User> {
  const [row] = await db.query<User>(
    `INSERT INTO users (id, email, name, password_hash, kind, diet, allergens, city, budget, spice_pref, address, lat, lng)
     VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11,$12,$13) RETURNING ${COLS}`,
    [crypto.randomUUID(), u.email ?? null, u.name ?? "Guest", u.password_hash ?? null, u.kind, u.diet ?? "nonveg", JSON.stringify(u.allergens ?? []), u.city ?? "Bengaluru",
      u.budget ?? null, u.spice_pref ?? null, u.address ?? null, u.lat ?? null, u.lng ?? null]);
  return row;
}

export const createGuest = (city?: User["city"]) => insertUser({ kind: "guest", city });
export const createEvalUser = (p: z.infer<typeof evalSchema>) => insertUser({ kind: "eval", name: "Evaluation user", ...p, budget: p.budget ? Math.floor(p.budget) : null });

/** A guest who signs up keeps the same account, so their cart, favourites and chat come with them. */
export async function register(input: z.infer<typeof registerSchema>, guest: User | null): Promise<User> {
  if ((await db.query("SELECT 1 FROM users WHERE email = $1", [input.email])).length) throw new AppError("EMAIL_TAKEN", "An account with this email already exists. Try logging in.", 409);
  const { password, email, name, ...profile } = input;
  const password_hash = await bcrypt.hash(password, 10);
  if (guest?.kind === "guest") {
    await db.query("UPDATE users SET email = $2, name = $3, password_hash = $4, kind = 'member' WHERE id = $1 AND kind = 'guest'", [guest.id, email, name, password_hash]);
    return updateProfile((await getUser(guest.id))!, profile);
  }
  return insertUser({ kind: "member", email, name, password_hash, ...profile });
}

const DUMMY_HASH = bcrypt.hashSync("no such user", 10);
export async function login(input: z.infer<typeof loginSchema>): Promise<User> {
  const [row] = await db.query<{ id: string; password_hash: string | null }>("SELECT id, password_hash FROM users WHERE email = $1", [input.email]);
  // Always compare, so response time does not reveal which emails exist.
  const ok = await bcrypt.compare(input.password, row?.password_hash ?? DUMMY_HASH);
  if (!row || !ok) throw new AppError("BAD_LOGIN", "That email and password don't match.", 401);
  return (await getUser(row.id))!;
}

/** Only ever called from an explicit profile edit by the person. Nothing inferred reaches diet or allergens. */
export async function updateProfile(user: User, patch: Partial<z.infer<typeof profileSchema>>): Promise<User> {
  const next = { ...user, ...patch };
  // Moving city without a new address resets the delivery point, otherwise ETA would use the old city.
  if (patch.city && patch.city !== user.city && patch.lat === undefined) Object.assign(next, { address: patch.address ?? null, lat: null, lng: null });
  const area = AREAS[next.city];
  if (!area) throw new AppError("BAD_CITY", "Unknown city.");
  const [row] = await db.query<User>(
    `UPDATE users SET name=$2, diet=$3, allergens=$4::jsonb, city=$5, budget=$6, spice_pref=$7, address=$8, lat=$9, lng=$10 WHERE id=$1 RETURNING ${COLS}`,
    [user.id, next.name, next.diet, JSON.stringify(next.allergens), next.city, next.budget, next.spice_pref, next.address, next.lat, next.lng]);
  return row;
}

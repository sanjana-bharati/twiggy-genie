import { config } from "../config.js";
import { AREAS } from "../domain/areas.js";
import type { User } from "../domain/types.js";

/** Roads are longer than a straight line. 1.3 is a common planning factor for cities. */
const ROAD_FACTOR = 1.3;

export function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(rad(bLat - aLat) / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(rad(bLng - aLng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h)) * ROAD_FACTOR;
}

export function deliveryPoint(user: Pick<User, "address" | "lat" | "lng" | "city">) {
  if (user.lat != null && user.lng != null) return { lat: user.lat, lng: user.lng, address: user.address || `Pinned location, ${user.city}`, isDefault: !user.address };
  const area = AREAS[user.city][0];
  return { lat: area.lat, lng: area.lng, address: user.address || `${area.name}, ${user.city}`, isDefault: true };
}

export function travel(user: Pick<User, "address" | "lat" | "lng" | "city">, r: { lat: number; lng: number }) {
  const p = deliveryPoint(user);
  const km = distanceKm(p.lat, p.lng, r.lat, r.lng);
  return { km: Math.round(km * 10) / 10, minutes: Math.max(1, Math.ceil((km / config.travelSpeedKmph) * 60)) };
}

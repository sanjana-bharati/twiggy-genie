import type { City } from "./types.js";

/** Approximate centre points of well-known areas. The first in each city is the default delivery point. */
export const AREAS: Record<City, { name: string; lat: number; lng: number }[]> = {
  Bengaluru: [
    { name: "MG Road", lat: 12.9755, lng: 77.6068 }, { name: "Koramangala", lat: 12.9352, lng: 77.6245 },
    { name: "Indiranagar", lat: 12.9784, lng: 77.6408 }, { name: "Jayanagar", lat: 12.925, lng: 77.5938 },
  ],
  Mumbai: [
    { name: "Bandra", lat: 19.0596, lng: 72.8295 }, { name: "Andheri", lat: 19.1197, lng: 72.8464 },
    { name: "Powai", lat: 19.1176, lng: 72.906 }, { name: "Dadar", lat: 19.0178, lng: 72.8478 },
  ],
  Delhi: [
    { name: "Connaught Place", lat: 28.6315, lng: 77.2167 }, { name: "Hauz Khas", lat: 28.5494, lng: 77.2001 },
    { name: "Karol Bagh", lat: 28.6519, lng: 77.1909 }, { name: "Lajpat Nagar", lat: 28.5677, lng: 77.2433 },
  ],
  Hyderabad: [
    { name: "Banjara Hills", lat: 17.4156, lng: 78.4347 }, { name: "HITEC City", lat: 17.4435, lng: 78.3772 },
    { name: "Charminar", lat: 17.3616, lng: 78.4747 }, { name: "Secunderabad", lat: 17.4399, lng: 78.4983 },
  ],
  Chennai: [
    { name: "T Nagar", lat: 13.0418, lng: 80.2341 }, { name: "Adyar", lat: 13.0012, lng: 80.2565 },
    { name: "Anna Nagar", lat: 13.085, lng: 80.2101 }, { name: "Egmore", lat: 13.0732, lng: 80.2609 },
  ],
  Pune: [
    { name: "Shivajinagar", lat: 18.5308, lng: 73.8475 }, { name: "Koregaon Park", lat: 18.5362, lng: 73.894 },
    { name: "Kothrud", lat: 18.5074, lng: 73.8077 }, { name: "Viman Nagar", lat: 18.5679, lng: 73.9143 },
  ],
};

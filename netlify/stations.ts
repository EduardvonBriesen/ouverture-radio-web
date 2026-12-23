// What a PUT to netlify/functions/adminStations.mts sends (a StoredStation,
// src/types.ts), checked.

import type {StoredStation} from "../src/types";

const MAX_FIELD = 100; // name, city, continent, instagram
const MAX_TEXT = 2000; // description
const MAX_URL = 2000; // website, url

const text = (value: unknown, max: number): string | null =>
  typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null;

const isUrl = (value: string): boolean => {
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
};

const isLat = (value: unknown): value is number | null =>
  value === null || (typeof value === "number" && Number.isFinite(value) && value >= -90 && value <= 90);
const isLon = (value: unknown): value is number | null =>
  value === null || (typeof value === "number" && Number.isFinite(value) && value >= -180 && value <= 180);

/** One station as sent (its preset, present: an edit, matched by it; else an
 * addition, the next preset assigned to it), its fields cut to length; null
 * when it is not one. */
export function parseStation(body: unknown): (Omit<StoredStation, "preset"> & {preset?: number}) | null {
  if (typeof body !== "object" || !body) return null;
  const b = body as Record<string, unknown>;
  const name = text(b.name, MAX_FIELD);
  const city = text(b.city, MAX_FIELD);
  const continent = text(b.continent, MAX_FIELD);
  const website = text(b.website, MAX_URL);
  const description = text(b.description, MAX_TEXT);
  const url = text(b.url, MAX_URL);
  if (!name || !city || !continent || !website || !description || !url) return null;
  if (!isUrl(website) || !isUrl(url)) return null;
  if (!isLat(b.lat) || !isLon(b.lon)) return null;
  if (b.instagram !== undefined && text(b.instagram, MAX_FIELD) === null) return null;
  if (b.titles !== undefined && typeof b.titles !== "boolean") return null;
  if (b.volume_db !== undefined && typeof b.volume_db !== "number") return null;
  if (b.hidden !== undefined && typeof b.hidden !== "boolean") return null;
  if (b.preset !== undefined && (typeof b.preset !== "number" || !Number.isInteger(b.preset) || b.preset < 1))
    return null;
  return {
    name,
    city,
    continent,
    website,
    description,
    url,
    lat: b.lat as number | null,
    lon: b.lon as number | null,
    ...(b.instagram !== undefined && {instagram: text(b.instagram, MAX_FIELD)!}),
    ...(b.titles !== undefined && {titles: b.titles as boolean}),
    ...(b.volume_db !== undefined && {volume_db: b.volume_db as number}),
    ...(b.hidden !== undefined && {hidden: b.hidden as boolean}),
    ...(b.preset !== undefined && {preset: b.preset as number}),
  };
}

/** Every station not hidden, in the shape the file (src/api/stations.json)
 * always had (GET /stations.json, netlify/functions/stations.mts): url and
 * titles/volume_db stay (a listener needs the stream; beo-sat-radio and
 * src/api/browser.ts already read them from there), only hidden itself goes. */
export function publicFields(list: StoredStation[]): Omit<StoredStation, "hidden">[] {
  return list.filter(s => !s.hidden).map(({hidden: _hidden, ...s}) => s);
}

/** The admin role (app_metadata.roles, set in the Netlify Identity dashboard
 * or admin.updateUser): the only one that may change the stations. */
export function isAdmin(user: {roles?: string[]} | null): boolean {
  return (user?.roles ?? []).includes("admin");
}

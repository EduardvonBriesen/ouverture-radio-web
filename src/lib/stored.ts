// What the page keeps in the browser (localStorage): a value as JSON, and the
// page's settings (api/pi.ts, api/browser.ts; the browser build's, signed in,
// also for the user on every device: api/account.ts).

import {SERVICES, type Service, type Settings} from "../types";

const SERVICE_KEY = "radio-web-service"; // its name from before there were settings

/** A value kept as JSON, or the fallback (none, or not JSON). */
export function load<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "") ?? fallback;
  } catch {
    return fallback;
  }
}

export function loadSettings(): Settings {
  const service = localStorage.getItem(SERVICE_KEY) as Service | null;
  return service && SERVICES.includes(service) ? {service} : {};
}

export function saveSettings(settings: Settings) {
  if (settings.service) localStorage.setItem(SERVICE_KEY, settings.service);
  else localStorage.removeItem(SERVICE_KEY);
}

// The page's settings, kept in the browser (api/pi.ts, api/browser.ts; the
// browser build's, signed in, also for the user on every device).

import {SERVICES, type Service, type Settings} from "../types";

const SERVICE_KEY = "radio-web-service"; // its name from before there were settings

export function loadSettings(): Settings {
  const service = localStorage.getItem(SERVICE_KEY) as Service | null;
  return service && SERVICES.includes(service) ? {service} : {};
}

export function saveSettings(settings: Settings) {
  if (settings.service) localStorage.setItem(SERVICE_KEY, settings.service);
  else localStorage.removeItem(SERVICE_KEY);
}

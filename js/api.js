// The radio's HTTP API (beo-radio-web).

/**
 * The current state:
 * {source, preset, on, playing, airplay, title, service, muted,
 *  stations: [{preset, name, city, lat, lon}]}
 */
export async function fetchState() {
  const response = await fetch("api/state", {cache: "no-store"});
  if (!response.ok) throw new Error(`state: HTTP ${response.status}`);
  return response.json();
}

/**
 * Send a command: "play 3", next, prev, pause, go, volup, voldown, mute,
 * standby. Resolves to "sent", "busy" (too many keys waiting) or "failed".
 */
export async function sendCommand(cmd) {
  try {
    const response = await fetch("api/cmd", {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({cmd}),
    });
    if (response.ok) return "sent";
    return response.status === 429 ? "busy" : "failed";
  } catch {
    return "failed";
  }
}

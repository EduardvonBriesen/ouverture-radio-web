# Ouverture radio web

The web page for a BeoSound Ouverture's internet radio, run by an MDTv2 on a
Raspberry Pi ([mdtv2-tools](https://github.com/EduardvonBriesen/mdtv2-tools),
`ouverture/`): an LCD-style dot-matrix display, the stations as a list with
continent and favorite filters, a dot-matrix WebGL globe of the station
cities, and the songs noted. Preact + TypeScript, on Vite.

Two builds from the same code:

| Build                 | Command             | Output              | API                                                                                                                                                                                                                                                                                                                                                  |
| --------------------- | ------------------- | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Browser** (default) | `pnpm run build`    | `dist-browser/`     | `src/api/browser.ts`: the stations play in the browser (no song titles; the ones that cannot, http:// and HLS streams, are left out); favorites and notes kept in the browser; a song noted is identified with Shazam through the relay (below), and its title can be edited. The Pi's API is not in this bundle. Netlify builds it (`netlify.toml`) |
| **Pi**                | `pnpm run build:pi` | `dist/` (committed) | `src/api/pi.ts`, on the server that serves the page: `beo-radio-web` on the Pi, `http://<the Pi>/` on the local network                                                                                                                                                                                                                              |

The two never talk to each other: the Pi serves its own copy, and the
browser build never connects to a Pi. The build mode (`--mode pi`, in
`vite.config.ts`) picks the API and the output folder.

## Develop

The tools are [Vite+](https://viteplus.dev/) (`vp`: Vite, Vitest, Oxlint), run through pnpm.

```sh
pnpm install                       # also sets up the pre-commit hook (vp staged: vp check --fix)
pnpm run dev                       # the browser build, no Pi needed (vp dev)
PI=192.168.77.35 pnpm run dev:pi    # the Pi's page, /api proxied to that Pi
pnpm exec vp check                 # format, lint and TypeScript, the components too
pnpm exec vp test                  # vitest (jsdom for the components)
```

Node 22.18 or later (`.nvmrc`). `vp dev`, `vp test`, `vp build` are Vite+'s own
commands; `vp run <name>` runs the `package.json` script of that name (`vp run build`:
the type check, the tests, then the build).

## Release to the Pi

```sh
pnpm run release                    # build dist/ and commit it
```

Then in mdtv2-tools, move the `ouverture/radio-web` submodule to that commit
and install as its README says (`ouverture/radio-web/dist` goes to
`/usr/local/share/beo-radio-web`). The Pi needs no Node.js.

## Layout

| Path                                                  | What                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `index.html`                                          | the page's head; sets the view, the text's dot and the heights before the first paint                                                                                                                                                                                                                                                                                                                                                                                            |
| `src/main.tsx`, `src/App.tsx`                         | renders the page; App puts the components together and wires the display and the globe to the state                                                                                                                                                                                                                                                                                                                                                                              |
| `src/radio/`                                          | `radio.ts`: the page's state and what its keys do (the state from the API, the station asked for, the display's lines, the filters, the view, the keyboard), tested in `radio.test.ts`; `RadioKeys.tsx`: START/STOP, the volume, MUTE, STANDBY, NOTE; `mediaSession.ts`: the lock screen and the media keys                                                                                                                                                                      |
| `src/stations/`                                       | `Filters.tsx` (continents, random, favorites), `StationList.tsx` and `StationRow.tsx`, `FavStar.tsx`, `Info.tsx` (the station's info)                                                                                                                                                                                                                                                                                                                                            |
| `src/notes/`                                          | `notes.ts`: the songs noted (fetched, added, removed, edited, searched); `NoteList.tsx` and `NoteItem.tsx` (tested in `NoteItem.test.tsx`)                                                                                                                                                                                                                                                                                                                                       |
| `src/ui/`                                             | reusable: `Key.tsx` (a key, its word on the display), `Tabs.tsx` (the views: ARIA tabs), `Caret.tsx` (the fields' LCD caret), `viewport.ts` (the visible height, the text fitted), `sound.ts` (the ticks), `layout.ts` (keys on the grid of characters, canvases on screen pixels), `press.ts` (a key seen pressed), `events.ts` (window and document events), `hint.ts` (the word in the display's corner); tested in `ui.test.tsx`                                             |
| `src/lib/store.ts`                                    | the shared state's objects: each field a signal (`@preact/signals`), so a component that reads it renders again when it is set                                                                                                                                                                                                                                                                                                                                                   |
| `src/lib/text.ts`                                     | the title rules (a station's name in or out of its title, a song or a show, the note of a song), tested in `text.test.ts`                                                                                                                                                                                                                                                                                                                                                        |
| `src/api/pi.ts`, `src/api/browser.ts`, `src/types.ts` | the API (`@api` is one or the other, by build mode) and its shapes                                                                                                                                                                                                                                                                                                                                                                                                               |
| `src/display/`                                        | `matrix.ts`, `font.ts`: the dot-matrix display and its 5x7 font; `DotMatrixDisplay.tsx`: the canvas, and its text for screen readers                                                                                                                                                                                                                                                                                                                                             |
| `src/globe/`                                          | `globe.ts`, `favicon.ts`: the WebGL globe, and the live tab icon drawn from it; `GlobeView.tsx`: its canvas                                                                                                                                                                                                                                                                                                                                                                      |
| `netlify/functions/identify.mts`                      | the browser build's relay, `POST /api/identify` (30 requests a minute an address): a clip of the stream (16 kHz mono PCM, decoded by the page) to Shazam with `shazam-api`, an unofficial client (it can stop working whenever Shazam changes something; GPL, so it runs only here, never in the page), and the station's own title (ICY, `netlify/icy.ts`), the program when the song is not found. Only the stations' streams. `pnpm run dev` serves it too (`vite.config.ts`) |
| `src/api/stations.json`                               | the browser build's stations: mdtv2-tools' `beo-sat-radio.toml.example`, as the Pi's `/api/stations` gives it, with the stream urls, less those a browser cannot play                                                                                                                                                                                                                                                                                                            |
| `public/`                                             | `land.bin`, `dot5x7.woff`, `favicon.svg`, `apple-touch-icon.png`, `og-image.png` (the link preview's picture)                                                                                                                                                                                                                                                                                                                                                                    |
| `tools/make-stations.py`                              | makes `src/api/stations.json` from mdtv2-tools' stations (run it from the submodule, or give the path)                                                                                                                                                                                                                                                                                                                                                                           |
| `tools/make-radio-web-font.py`                        | makes `public/dot5x7.woff` from `src/display/font.ts` (needs fontTools)                                                                                                                                                                                                                                                                                                                                                                                                          |
| `tools/make-radio-web-assets.py`                      | makes `public/land.bin` and the icons from Natural Earth's 110m land GeoJSON                                                                                                                                                                                                                                                                                                                                                                                                     |

## License

CC BY-NC-SA 4.0, as mdtv2-tools.

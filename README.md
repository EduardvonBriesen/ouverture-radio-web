# Ouverture radio web

The web page for a BeoSound Ouverture's internet radio, run by an MDTv2 on a
Raspberry Pi ([mdtv2-tools](https://github.com/EduardvonBriesen/mdtv2-tools),
`ouverture/`): an LCD-style dot-matrix display, the stations as a list with
continent and favorite filters, a dot-matrix WebGL globe of the station
cities, and the songs noted. Vite + TypeScript, no framework.

Two builds from the same code:

| Build | Command | Output | API |
|---|---|---|---|
| **Browser** (default) | `pnpm run build` | `dist-browser/` | `src/api/browser.ts`: the stations play in the browser (no song titles; the ones that cannot, http:// and HLS streams, are left out); favorites and notes kept in the browser; a song noted is identified with Shazam through the relay (below), and its title can be edited. The Pi's API is not in this bundle. Netlify builds it (`netlify.toml`) |
| **Pi** | `pnpm run build:pi` | `dist/` (committed) | `src/api/pi.ts`, on the server that serves the page: `beo-radio-web` on the Pi, `http://<the Pi>/` on the local network |

The two never talk to each other: the Pi serves its own copy, and the
browser build never connects to a Pi. The build mode (`--mode pi`, in
`vite.config.ts`) picks the API and the output folder.

## Develop

```sh
pnpm install
pnpm run dev                       # the browser build, no Pi needed
PI=192.168.77.35 pnpm run dev:pi    # the Pi's page, /api proxied to that Pi
pnpm run typecheck
```

## Release to the Pi

```sh
pnpm run release                    # build dist/ and commit it
```

Then in mdtv2-tools, move the `ouverture/radio-web` submodule to that commit
and install as its README says (`ouverture/radio-web/dist` goes to
`/usr/local/share/beo-radio-web`). The Pi needs no Node.js.

## Layout

| Path | What |
|---|---|
| `index.html` | the page; sets the view, the text's dot and the heights before the first paint |
| `src/main.ts` | wiring: the state, the display, the list, the keys, favorites |
| `src/notes.ts` | the songs noted: the list, its search, editing, the NOTE key |
| `src/text.ts` | the title rules (a station's name in or out of its title, a song or a show, the note of a song), tested in `src/text.test.ts` |
| `src/api/pi.ts`, `src/api/browser.ts`, `src/types.ts` | the API (`@api` is one or the other, by build mode) and its shapes |
| `netlify/functions/identify.mts` | the browser build's relay, `POST /api/identify`: a clip of the stream (16 kHz mono PCM, decoded by the page) to Shazam with `shazam-api`, an unofficial client (it can stop working whenever Shazam changes something; GPL, so it runs only here, never in the page), and the station's own title (ICY), the program when the song is not found. Only the stations' streams. `pnpm run dev` serves it too (`vite.config.ts`) |
| `src/display/` | `matrix.ts`, `font.ts`, `caret.ts`: the dot-matrix display, its 5x7 font, the fields' LCD caret |
| `src/globe/` | `globe.ts`, `favicon.ts`: the WebGL globe, and the live tab icon drawn from it |
| `src/sound.ts` | the hover and click ticks |
| `src/api/stations.json` | the browser build's stations: mdtv2-tools' `beo-sat-radio.toml.example`, as the Pi's `/api/stations` gives it, with the stream urls, less those a browser cannot play |
| `public/` | `land.bin`, `dot5x7.woff`, `favicon.svg`, `apple-touch-icon.png`, `og-image.png` (the link preview's picture) |
| `tools/make-stations.py` | makes `src/api/stations.json` from mdtv2-tools' stations (run it from the submodule, or give the path) |
| `tools/make-radio-web-font.py` | makes `public/dot5x7.woff` from `src/display/font.ts` (needs fontTools) |
| `tools/make-radio-web-assets.py` | makes `public/land.bin` and the icons from Natural Earth's 110m land GeoJSON |

## License

CC BY-NC-SA 4.0, as mdtv2-tools.

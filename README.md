# Ouverture radio web

The web page for a BeoSound Ouverture's internet radio, run by an MDTv2 on a
Raspberry Pi ([mdtv2-tools](https://github.com/EduardvonBriesen/mdtv2-tools),
`ouverture/`): an LCD-style dot-matrix display, the stations as a list with
continent and favorite filters, a dot-matrix WebGL globe of the station
cities, and the songs noted. Vite + TypeScript, no framework.

Two builds from the same code:

| Build | Command | Output | API |
|---|---|---|---|
| **Pi** | `pnpm run build` | `dist/` (committed) | the real one, on the server that serves the page: `beo-radio-web` on the Pi, `http://<the Pi>/` on the local network |
| **Demo** | `pnpm run build:demo` | `dist-demo/` | `src/api-demo.ts`: the radio simulated in the browser, nothing plays; favorites and notes kept in the browser. The real API is not in this bundle. Netlify builds it (`netlify.toml`) |

The two never talk to each other: the Pi serves its own copy, and the demo
never connects to a Pi.

## Develop

```sh
pnpm install
pnpm run dev:demo                   # the demo, no Pi needed
PI=192.168.77.35 pnpm run dev       # the real page, /api proxied to that Pi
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
| `src/main.ts` | wiring: the state, the display, the list, the keys, notes, favorites |
| `src/api.ts`, `src/api-demo.ts`, `src/types.ts` | the API (`@api` is one or the other, by build mode) and its shapes |
| `src/matrix.ts`, `src/font.ts` | the dot-matrix display and its 5x7 font |
| `src/globe.ts`, `src/favicon.ts` | the WebGL globe, and the live tab icon drawn from it |
| `src/caret.ts`, `src/sound.ts` | the fields' LCD caret; the hover and click ticks |
| `src/demo-stations.json` | the demo's stations: mdtv2-tools' `beo-sat-radio.toml.example`, as the Pi's `/api/stations` gives it |
| `public/` | `land.bin`, `dot5x7.woff`, `favicon.svg`, `apple-touch-icon.png` |
| `tools/make-radio-web-font.py` | makes `public/dot5x7.woff` from `src/font.ts` (needs fontTools) |
| `tools/make-radio-web-assets.py` | makes `public/land.bin` and the icons from Natural Earth's 110m land GeoJSON |

## License

CC BY-NC-SA 4.0, as mdtv2-tools.

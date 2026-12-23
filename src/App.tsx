// The Ouverture radio page: the head, the dot-matrix display, the keys, the
// filters and the station list, and below it the globe, the station's info
// or the notes (tabs). The state comes from the API (watchState); the
// components show it and call radio.ts.

import "./App.css";
import {watchState} from "@api";
import {effect} from "@preact/signals";
import {useEffect, useLayoutEffect, useRef, useState} from "preact/hooks";
import {DotMatrixDisplay, type DisplayHandle} from "./display/DotMatrixDisplay";
import {GlobeView, type GlobeHandle} from "./globe/GlobeView";
import type {Explored} from "./globe/globe";
import {NoteList} from "./notes/NoteList";
import {Devices, TITLE, controlledName} from "./config/Devices";
import {Config} from "./config/Config";
import {HandleStart, Join, askHandle} from "./config/Account";
import {handleWanted, invite} from "./api/invite";
import {others} from "./api/listeners";
import {onKeydown} from "./radio/keyboard";
import {useMediaSession} from "./radio/mediaSession";
import {RadioKeys} from "./radio/RadioKeys";
import {
  RENDER_MS,
  VIEWS,
  chooseOnGlobe,
  describe,
  expire,
  explore,
  noneChosen,
  onState,
  page,
  playing,
  preset,
  preview,
  radio,
  scrollToStation,
  setView,
  showMessage,
  stationOf,
  typedPreset,
  viewFromHash,
} from "./radio/radio";
import {Filters} from "./stations/Filters";
import {Info} from "./stations/Info";
import {StationList} from "./stations/StationList";
import {Caret} from "./ui/Caret";
import {GridCursor} from "./ui/GridCursor";
import {useEvent} from "./ui/events";
import {hint} from "./ui/hint";
import {blip, click, haptic, useHoverSound} from "./ui/sound";
import {Key} from "./ui/Key";
import {Tabs} from "./ui/Tabs";
import {followMiddle, gridDot, onPixels, scrollOnDots} from "./ui/layout";
import {useViewport} from "./ui/viewport";

const SCROLLED = ".stations, .panel-body"; // their content moved by --scroll-off (StationList.css, styles/global.css)

// CONFIG is not among them: its key is in the head's corner
const TABS = VIEWS.filter(id => id !== "config").map(id => ({id, text: id.toUpperCase()}));
const WIDE_TABS = TABS.filter(tab => tab.id !== "globe"); // the globe beside the page
const RULE = "-".repeat(120); // cut to the page's width (App.css)
// signed in, the devices in the head (the browser build's; the Pi's page is the Pi's)
const DEVICES = import.meta.env.MODE !== "pi";
// the device the page plays on, on the idle display too (MAC/N.RADIO)
if (DEVICES) effect(() => void (page.device = controlledName()));

// the mouse on the globe points at a station: shown as hovered (lit in the
// list, brought into view there, in the info); the globe turns on. Played
// while none is chosen (a click chooses it), until the mouse leaves it.
function point(p: number | null) {
  if (p != null && p !== page.pointedPreset) blip();
  page.pointedPreset = p;
  preview(p);
  if (p != null) scrollToStation(p);
}
function chooseCity(p: number) {
  click();
  chooseOnGlobe(p);
}
// a finger on the globe: a city reached ticks (heard, felt where the phone
// can), locked in clicks; let go on it, felt
function exploreCity(e: Explored | null, held: boolean) {
  if (e && e.preset !== page.explore?.preset) {
    blip();
    haptic(5);
  }
  if (e?.locked && !(page.explore?.preset === e.preset && page.explore.locked)) {
    click();
    haptic(15);
  }
  explore(e, held);
}
// let go on a city locked in: chosen (clicked when it locked)
const release = (p: number) => {
  haptic(15);
  chooseOnGlobe(p);
};

/** Out of CONFIG (it took the whole column, App.tsx): INFO on a wide screen, else GLOBE, as before it did. */
function closeConfig() {
  setView(page.wide ? "info" : "globe");
}

export function App() {
  const display = useRef<DisplayHandle>(null);
  const globe = useRef<GlobeHandle>(null);
  const head = useRef<HTMLElement>(null);
  const rec = useRef<HTMLSpanElement>(null);
  const pageEl = useRef<HTMLElement>(null);
  // first here, signed out: a handle asked for, on a page of its own (before
  // the first paint, else the radio flashes first: getUser is a cookie read,
  // settled within the same microtask on the usual path)
  const [askingHandle, setAskingHandle] = useState(false);
  useLayoutEffect(() => {
    if (DEVICES) void askHandle().then(setAskingHandle);
  }, []);
  const lines = describe();
  const sounding = Boolean(page.state?.playing || page.state?.airplay);

  useViewport(() => display.current?.resize());
  useHoverSound();
  useMediaSession(
    radio() ? stationOf(preset()) : undefined,
    playing(),
    page.state?.playing && !page.pending ? page.state.title : "",
    p => globe.current?.artwork(p) ?? "",
  );
  useEvent(document, "keydown", onKeydown);
  // the station list, INFO, NOTES and CONFIG scrolled: their text still on the grid of dots
  useEvent(
    document,
    "scroll",
    event => {
      if (event.target instanceof HTMLElement && event.target.matches(SCROLLED)) scrollOnDots(event.target);
    },
    true,
  );
  useEvent(window, "hashchange", () => setView(viewFromHash()));

  useEffect(() => {
    document.title = lines.title;
  }, [lines.title]);
  // the view shown: the root's data-view (App.css; index.html sets it first)
  useEffect(() => {
    document.documentElement.dataset.view = page.view;
  }, [page.view]);
  // the head's red dot (App.css) blinks on the clock the globe's does
  // (performance.now()): in unison, from when it starts
  useEffect(() => {
    if (sounding) for (const blink of head.current!.getAnimations({subtree: true})) blink.startTime = 0;
  }, [sounding]);

  // the page on whole screen pixels (centred, it may fall between two): all
  // in it on the display's grid, as App.css lays it out in whole dots
  useEffect(() => onPixels(pageEl.current!), []);
  // the head's red dot on the display's grid of dots, as the globe's and the mouse's
  useEffect(() => onPixels(rec.current!, () => gridDot(display.current?.grid() ?? null)), []);

  // the list's middle: the wide screen's globe level with it (GlobeView.css)
  useEffect(() => followMiddle(document.querySelector<HTMLElement>(".list")!, "--list-mid"), []);

  useEffect(() => {
    const watch = watchState(onState, () => showMessage("no connection"));
    const visible = () => {
      if (!document.hidden) watch.reconnect();
    };
    document.addEventListener("visibilitychange", visible);
    const timer = setInterval(expire, RENDER_MS);
    return () => {
      watch.close();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", visible);
    };
  }, []);

  // who listens to which station, by preset (api/listeners.ts)
  const listening = () => {
    const by: Record<number, string[]> = {};
    for (const o of others()) {
      const s = page.state?.stations.find(s => s.name === o.station);
      if (s) (by[s.preset] ??= []).push(o.handle);
    }
    return by;
  };
  // on a wide screen beside the page (moved there: made anew), else a view below the list
  const globeView = (
    <GlobeView
      ref={globe}
      {...(page.wide
        ? {}
        : {role: "tabpanel", "aria-labelledby": "view-globe", tabindex: page.view === "globe" ? 0 : -1})}
      stations={page.state?.stations ?? []}
      active={radio() ? preset() : null}
      playing={Boolean(page.state?.playing)}
      chosen={!noneChosen()}
      hovered={typedPreset() ?? page.hoveredPreset}
      listening={listening()}
      labelled={typedPreset() ?? page.hoveredPreset ?? page.pointedPreset ?? page.explore?.preset ?? null}
      grid={() => display.current?.grid() ?? null}
      onExplore={exploreCity}
      onPoint={point}
      onChoose={chooseCity}
      onRelease={release}
    />
  );

  return (
    <>
      <Caret />
      <GridCursor grid={() => display.current?.grid() ?? null} />
      {/* or logged in, the account with none (api/account.ts) */}
      {(askingHandle || handleWanted.value) && (
        <HandleStart
          onDone={() => {
            setAskingHandle(false);
            handleWanted.value = false;
          }}
        />
      )}
      {/* invited: a password, on a page of its own */}
      {DEVICES && invite.value && <Join />}
      <main class="page" inert={askingHandle || handleWanted.value} ref={pageEl}>
        {/* the red dot before it blinks while something plays: the radio or AirPlay */}
        <header class={sounding ? "head playing" : "head"} ref={head}>
          <span class="head-title">
            <span class="rec" ref={rec} />
            {/* signed in, the devices in the name's place: the one playing, the others beside (Devices.tsx) */}
            {DEVICES ? <Devices /> : TITLE}
          </span>
          {/* CONFIG below the list, lit while shown; again, the default view back */}
          <Key
            id="view-config"
            class="head-config"
            text="CONFIG"
            aria-pressed={page.view === "config"}
            onClick={() => (page.view === "config" ? closeConfig() : setView("config"))}
          />
        </header>

        <DotMatrixDisplay ref={display} line1={lines.line1} line2={lines.line2} corner={hint.word || lines.corner} />
        <RadioKeys />
        <div class="rule" aria-hidden="true">
          {RULE}
        </div>
        {/* CONFIG, the whole column below this rule now, not one of the
            tabs below the list any more: .browse (data-view toggles which
            of the two shows, App.css) kept mounted throughout, not
            unmounted and mounted again each time - .list's own middle
            (--list-mid, ui/layout.ts followMiddle) stays tracked on the
            one element, so the globe beside the page does not lose it
            and jump while CONFIG is shown */}
        <div class="browse">
          <Filters />
          <StationList />
          <div class="rule" aria-hidden="true">
            {RULE}
          </div>

          {/* below the list, the rest: the globe with the station cities (on a
              wide screen beside the page), the station's info, or the notes;
              the tabs in its corner choose */}
          <div class="globe-box">
            {!page.wide && globeView}
            <Info role="tabpanel" aria-labelledby="view-info" />
            <NoteList role="tabpanel" aria-labelledby="view-notes" />
            <Tabs
              class="views"
              aria-label="View"
              prefix="view"
              tabs={page.wide ? WIDE_TABS : TABS}
              selected={page.view}
              onSelect={setView}
            />
          </div>
        </div>
        <Config role="region" aria-labelledby="view-config" onClose={closeConfig} />
      </main>
      {page.wide && globeView}
    </>
  );
}

// The station's info, in the globe's place: the one typed, hovered or
// pointed at, else the one playing; its place, its words, its Instagram, its
// website, and the others listening there (api/listeners.ts: signed in).

import "./Info.css";
import type {HTMLAttributes} from "preact";
import {useEffect, useRef} from "preact/hooks";
import {others} from "../api/listeners";
import {playedMs} from "../lib/played";
import {pad} from "../lib/text";
import {page, preset, stationOf, typedPreset} from "../radio/radio";
import {FavStar} from "./FavStar";

/** A website as text: no scheme, no www., no trailing slash. */
const shortUrl = (url: string) =>
  url
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/$/, "");

/** Play time as text: 1H 05M, 12M, under a minute 0M. */
export const playTime = (ms: number) => {
  const m = Math.floor(ms / 60000);
  return m >= 60 ? `${Math.floor(m / 60)}H ${pad(m % 60)}M` : `${m}M`;
};

export function Info(props: HTMLAttributes<HTMLElement>) {
  const body = useRef<HTMLDivElement>(null);
  const station = stationOf(typedPreset() ?? page.hoveredPreset ?? page.pointedPreset ?? preset());
  const website = station && /^https?:\/\//.test(station.website ?? "") ? station.website : "";
  const instagram = /^[\w.]{1,30}$/.test(station?.instagram ?? "") ? station!.instagram : ""; // a handle: letters, digits, _ and .
  const here = station ? others().filter(o => o.station === station.name) : [];
  useEffect(() => {
    // another station: from its top
    body.current!.scrollTop = 0;
  }, [station?.preset]);

  return (
    <section id="info" class="panel info" {...props}>
      <p class="panel-head info-name">
        <span>{station ? `${pad(station.preset)} ${station.name}` : "NO STATION"}</span>
        <FavStar station={station} />
      </p>
      <div class="panel-body" ref={body}>
        <p class="info-place">
          <span>{station ? [station.city, station.continent].filter(Boolean).join(" / ") : ""}</span>
          <span>{station ? `${playTime(station.played ?? playedMs(station.name))}` : ""}</span>
        </p>
        {here.length > 0 && (
          <p class="info-here">
            listening with{" "}
            {here.map((o, i) => (
              <span key={o.id} class="info-handle">
                {i > 0 && " "}@{o.handle}
              </span>
            ))}
          </p>
        )}
        <p class="info-text">{station?.description ?? ""}</p>
        {(instagram || website) && (
          <p class="info-links">
            {instagram && (
              <a class="info-link" target="_blank" rel="noopener" href={`https://www.instagram.com/${instagram}/`}>
                @{instagram}
              </a>
            )}
            {instagram && website && " / "}
            {website && (
              <a class="info-link" target="_blank" rel="noopener" href={website}>
                {shortUrl(website)}
              </a>
            )}
          </p>
        )}
      </div>
    </section>
  );
}

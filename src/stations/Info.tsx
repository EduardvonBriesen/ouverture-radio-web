// The station's info, in the globe's place: the one typed, hovered or
// pointed at, else the one playing; its place, its words, its website.

import type {HTMLAttributes} from "preact";
import {useEffect, useRef} from "preact/hooks";
import {pad} from "../lib/text";
import {page, preset, stationOf, typedPreset} from "../radio/radio";
import {FavStar} from "./FavStar";

/** A website as text: no scheme, no www., no trailing slash. */
const shortUrl = (url: string) =>
  url
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/$/, "");

export function Info(props: HTMLAttributes<HTMLElement>) {
  const body = useRef<HTMLDivElement>(null);
  const station = stationOf(typedPreset() ?? page.hoveredPreset ?? page.pointedPreset ?? preset());
  const website = station && /^https?:\/\//.test(station.website ?? "") ? station.website : "";
  useEffect(() => {
    // another station: from its top
    body.current!.scrollTop = 0;
  }, [station?.preset]);

  return (
    <section id="info" class="info" {...props}>
      <p class="info-name">
        <span id="info-name">{station ? `${pad(station.preset)}  ${station.name}` : "NO STATION"}</span>
        <FavStar station={station} id="info-fav" />
      </p>
      <div id="info-body" class="info-body" ref={body}>
        <p id="info-place" class="info-place">
          {station ? [station.city, station.continent].filter(Boolean).join(" / ") : ""}
        </p>
        <p id="info-text" class="info-text">
          {station?.description ?? ""}
        </p>
        <a id="info-link" class="info-link" target="_blank" rel="noopener" hidden={!website} href={website || "#"}>
          {website ? shortUrl(website) : ""}
        </a>
      </div>
    </section>
  );
}

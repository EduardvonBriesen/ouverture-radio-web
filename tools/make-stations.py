#!/usr/bin/env python3
"""Make src/api/stations.json, the browser build's stations: mdtv2-tools'
beo-sat-radio.toml.example as the Pi's /api/stations gives it, with each
station's stream url (the browser plays them) and titles: false where the
station's titles are noise (the relay, netlify/functions/identify.mts, reads them).

Usage:
  python3 tools/make-stations.py [path/to/mdtv2-tools/ouverture]

The default path is the folder this repo sits in as a submodule (radio-web).
"""
import importlib.machinery
import importlib.util
import json
import os
import sys
import tomllib
import types

HERE = os.path.dirname(os.path.abspath(__file__))
OUVERTURE = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "..", "..")
os.environ["BEO_SAT_RADIO_CONFIG"] = os.path.join(OUVERTURE, "beo-sat-radio.toml.example")

sys.modules.setdefault("redis", types.ModuleType("redis"))   # the Pi's; stations() needs none
# beo-radio-web has no .py: load it by path, for its stations() and stream_url()
loader = importlib.machinery.SourceFileLoader("beo_radio_web", os.path.join(OUVERTURE, "beo-radio-web"))
spec = importlib.util.spec_from_loader(loader.name, loader)
web = importlib.util.module_from_spec(spec)
loader.exec_module(web)

# shortcut: these failed from here on 2026-12-18 (502, TLS); try them again when the stations change
DOWN = {"KEXP", "SomaFM Groove Salad", "CKUT 90.3"}

# titles = false: the station's titles are noise; the relay does not read them
# (as beo-now-playing, which shows none); numbered as beo-sat-radio does
no_titles, n = set(), 0
with open(os.environ["BEO_SAT_RADIO_CONFIG"], "rb") as f:
    for st in tomllib.load(f).get("station", []):
        n = int(st.get("preset", n + 1))
        if st.get("titles") is False:
            no_titles.add(n)

stations = [{**s, "url": web.stream_url(s["preset"]) or ""} | ({"titles": False} if s["preset"] in no_titles else {})
            for s in web.stations()]
assert stations and all(s["url"] for s in stations), "no stations, or one without a url"
# the browser build is https (Netlify): http:// streams are blocked there, and HLS plays only in Safari
stations = [s for s in stations if s["url"].startswith("https://") and ".m3u8" not in s["url"]
            and s["name"] not in DOWN]
with open(os.path.join(HERE, "..", "src", "api", "stations.json"), "w") as f:
    json.dump(stations, f, ensure_ascii=False, indent=1)
    f.write("\n")
print(f"{len(stations)} stations")

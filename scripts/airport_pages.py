"""Publish dated airport summaries and compact daily chart inputs from the same receipts."""
from datetime import datetime
from html import escape
import json
from score import scores
from station_days import add_matches

BASE = "https://coolcode.ca/forecastreceipt/"
OPENWEATHER_CREDIT = '<a class="ow" href="https://openweathermap.org/">Weather data provided by OpenWeather</a> · <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0 content</a> · <a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL 1.0 database</a>.'

# Only airports with a matching observation series in Flight Weather.
CODES = dict(halifax="CYHZ", calgary="CYYC", regina="CYQR", winnipeg="CYWG",
             toronto="CYYZ", montreal="CYUL", moncton="CYQM", charlottetown="CYYG",
             stjohns="CYYT", whitehorse="CYXY", yellowknife="CYZF", iqaluit="CYFB")


def read(path):
    return json.loads(path.read_text())


def summary(rows):
    count = sum(r["matched"] for r in rows)
    if not count:
        return "<td>0</td><td>—</td><td>—</td>"
    mae = sum(r["sum_absolute"] for r in rows) / count
    bias = sum(r["sum_error"] for r in rows) / count
    return f"<td>{count:,}</td><td>{mae:.2f} °C</td><td>{bias:+.2f} °C</td>"


def build_airports(stage):
    data = stage / "data"
    catalog = read(data / "index.json")
    daily = data / "daily"
    daily.mkdir()
    checked = datetime.fromisoformat(catalog["checked"].replace("Z", "+00:00"))
    urls, links = [BASE], []
    station_days = {}
    for key, station in catalog["stations"].items():
        name = escape(station["name"])
        path = f"airports/{key}/"
        url = BASE + path
        urls.append(url)
        links.append(f'<a href="./{path}">{name}</a>')
        observed = read(data / "observed" / f"{key}.json")
        parts = []
        for provider, label in catalog["providers"].items():
            entries = [r for r in catalog["receipts"] if r["station"] == key and r["provider"] == provider]
            receipts = [(r, read(data / r["path"])) for r in entries]
            cells = scores(receipts, observed, station["zone"], checked, daily=True)
            if provider == 'noaa-gfs':
                add_matches(station_days, key, station, CODES.get(key), observed, receipts, checked)
                scored_days = {cell["date"] for cell in cells if cell["matched"]}
                if scored_days != station_days[station["climate_id"]]["days"].keys():
                    raise ValueError('Station day coverage differs from the published daily scores')
            (daily / f"{key}-{provider}.json").write_text(json.dumps(cells, separators=(",", ":")))
            if not entries:
                continue
            first = min(r["capture"] for r in entries)[:10]
            days = (1,) if provider == "metoffice-global-spot" else range(1, 6)
            rows = "".join(f'<tr><td>{(d-1)*24}–{d*24} h</td>{summary([r for r in cells if r["day"] == d])}</tr>' for d in days)
            dates = sorted(r["date"] for r in cells if r["matched"])
            coverage = f"Matched local dates run from {dates[0]} to {dates[-1]}, with possible gaps." if dates else "Waiting for the first matching station reading."
            credit = '<p><a href="https://datahub.metoffice.gov.uk/">Powered by Met Office data</a>. First 24 hours.</p>' if provider == "metoffice-global-spot" else ""
            if provider == "openweather":
                credit = f"<p>{OPENWEATHER_CREDIT}</p>"
            parts.append(f'''<section class="card"><h2>{escape(label)}</h2>
{credit}<p>{len(entries)} saved forecasts since {first} UTC. {coverage}</p>
<p><a href="../../?station={key}&amp;provider={provider}&amp;day=1#accuracy">Graph daily errors at {name} →</a> · <a href="../../?station={key}&amp;provider={provider}#threshold">Check a temperature threshold →</a></p>
<div class="scroll" tabindex="0" role="region" aria-label="Errors by lead time"><table>
<thead><tr><th>Hours ahead</th><th>Matches</th><th>Mean size</th><th>Bias</th></tr></thead><tbody>{rows}</tbody></table></div></section>''')
        flight = (f'<a href="https://coolcode.ca/flightweather/?airport={CODES[key]}#workspace">Flight Weather at {CODES[key]}</a> · '
                  if key in CODES else "")
        title = f"{name} temperature forecast accuracy"
        desc = f"How close were forecasts at {name}? Compare one to five days ahead against measured airport temperatures and see when forecasts ran warm or cold."
        out = stage / path
        out.mkdir(parents=True)
        (out / "index.html").write_text(f'''<!doctype html><html lang="en-CA"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>{title} · CoolCode</title>
<meta name="description" content="{desc}"><link rel="canonical" href="{url}"><meta property="og:title" content="{title}">
<meta property="og:description" content="{desc}"><meta property="og:url" content="{url}">
<link rel="stylesheet" href="../../style.css"><script defer src="/assets/tool-metrics.js" referrerpolicy="no-referrer"></script></head>
<body data-tool-id="forecastreceipt"><header><a href="/">CoolCode.ca</a><a href="../../">Forecast Receipt</a></header>
<main><h1>{title}</h1><p>{desc}</p><p>Archive checked {checked:%Y-%m-%d %H:%M} UTC · ECCC climate station {escape(station["climate_id"])}</p>
<p>Mean size is the average distance from the thermometer. Smaller is closer. Bias keeps the sign, so positive means too warm and negative means too cold. Each saved estimate with an unflagged reading counts, including repeated predictions for one hour. Lead starts at capture and includes the upper hour in each row. A dash means no matches. Dates and weather can differ across rows.</p>
{''.join(parts)}<p>{flight}<a href="/weatherarchive/">Weather Archive</a> · <a href="../../#airports">Other airports</a></p>
<p>By Jeffrey Dyer · Calculated from <a href="https://open-meteo.com/en/docs/single-runs-api">NOAA GFS via Open-Meteo</a> (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>) and <a href="https://api.weather.gc.ca/collections/climate-hourly">Environment and Climate Change Canada hourly observations</a> under the <a href="https://eccc-msc.github.io/open-data/licence/readme_en/">ECCC licence</a>.</p></main></body></html>''')
    count = sum(len(s['days']) for s in station_days.values())
    (data / 'station-days.json').write_text(json.dumps(
        dict(schema=1, checked=catalog['checked'], count=count, stations=station_days),
        ensure_ascii=False, separators=(',', ':'))+'\n')
    (data / "flight-codes.json").write_text(json.dumps(CODES))
    (stage / "sitemap.xml").write_text('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
        "".join(f"<url><loc>{url}</loc></url>" for url in urls) + "</urlset>\n")
    return " · ".join(links)

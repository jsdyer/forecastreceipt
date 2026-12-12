"""Capture forecasts while their valid times are still in the future, then reconcile ECCC hours."""
import json
import math
import os
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from score import scores

DATA = Path(__file__).resolve().parents[1] / "web/data"
UTC = timezone.utc
# These records begin after the 2026 changes in BC, AB and NT. Explicit
# year-round offsets also work on browsers and runners with older time rules.
STATIONS = {
    "langley": dict(name="Langley Regional, BC", climate_id="1104570", lat=49.100833, lon=-122.630833, zone="Etc/GMT+7"),
    "halifax": dict(name="Halifax Stanfield, NS", climate_id="8202251", lat=44.881111, lon=-63.508611, zone="America/Halifax"),
    "calgary": dict(name="Calgary International, AB", climate_id="3031092", lat=51.122500, lon=-114.013333, zone="Etc/GMT+6"),
    "regina": dict(name="Regina International, SK", climate_id="4016566", lat=50.432222, lon=-104.666111, zone="America/Regina"),
    # All Winnipeg receipts postdate Manitoba’s permanent UTC-5 transition.
    # Use a fixed offset so a stale tzdb cannot shift winter hours.
    "winnipeg": dict(name="Winnipeg International, MB", climate_id="5023227", lat=49.910000, lon=-97.240000, zone="Etc/GMT+5"),
    "toronto": dict(name="Toronto Pearson, ON", climate_id="6158731", lat=43.676667, lon=-79.630556, zone="America/Toronto"),
    "montreal": dict(name="Montréal–Trudeau, QC", climate_id="7025251", lat=45.470556, lon=-73.740833, zone="America/Toronto"),
    "moncton": dict(name="Greater Moncton, NB", climate_id="8103201", lat=46.112222, lon=-64.678611, zone="America/Moncton"),
    "charlottetown": dict(name="Charlottetown, PE", climate_id="8300301", lat=46.289167, lon=-63.119167, zone="America/Halifax"),
    "stjohns": dict(name="St. John’s International, NL", climate_id="8403505", lat=47.618611, lon=-52.752500, zone="America/St_Johns"),
    "whitehorse": dict(name="Whitehorse, YT", climate_id="2101303", lat=60.709444, lon=-135.067222, zone="America/Whitehorse"),
    "yellowknife": dict(name="Yellowknife, NT", climate_id="2204101", lat=62.463056, lon=-114.440278, zone="Etc/GMT+6"),
    "iqaluit": dict(name="Iqaluit, NU", climate_id="2402596", lat=63.756667, lon=-68.556111, zone="America/Iqaluit"),
}
GFS = "noaa-gfs"
OWM = "openweather"
MET = "metoffice-global-spot"
MET_ENDPOINT = "https://data.hub.api.metoffice.gov.uk/sitespecific/v0/point/hourly"
LABELS = {GFS: "NOAA GFS via Open-Meteo", OWM: "OpenWeather", MET: "UK Met Office Global Spot"}
LICENSES = {GFS: "https://creativecommons.org/licenses/by/4.0/", OWM: "https://opendatacommons.org/licenses/odbl/1-0/",
            MET: "https://datahub.metoffice.gov.uk/support/faqs"}


def stamp(value):
    return value.astimezone(UTC).isoformat(timespec="seconds").replace("+00:00", "Z")


def parse(value):
    # The GeoMet UTC_DATE field and Open-Meteo GMT hourly fields can omit a suffix.
    dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt.astimezone(UTC)


def load(path, default=None):
    return json.loads(path.read_text()) if path.exists() else default


def save(path, value, exclusive=False):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("x" if exclusive else "w") as output:
        json.dump(value, output, indent=1, ensure_ascii=False, allow_nan=False)
        output.write("\n")


class SourceError(Exception):
    """Include only a public source name and status, never a credential-bearing URL."""


def get(endpoint, parameters, headers=None):
    url = endpoint + "?" + urlencode(parameters)
    request = Request(url, headers={"User-Agent": "CoolCode-ForecastReceipt/1.0"})
    for name, value in (headers or {}).items():
        request.add_unredirected_header(name, value)
    for attempt in range(2):
        try:
            with urlopen(request, timeout=24) as response:
                return json.load(response)
        except HTTPError as exc:
            if exc.code < 500 or attempt:
                raise SourceError(f"HTTP {exc.code}") from None
        except (URLError, OSError, ValueError):
            if attempt:
                raise SourceError("unavailable or invalid response") from None
        time.sleep(1)


def temperature(value):
    return type(value) in (int, float) and math.isfinite(value) and -100 <= value <= 65


def future_points(points, captured, provider=GFS):
    horizon = timedelta(days=1 if provider == MET else 5)
    found = {}
    for valid, value in points:
        if temperature(value) and captured < valid <= captured + horizon and valid.hour % 3 == 0 and valid.minute == valid.second == 0:
            key = stamp(valid)
            if key in found:
                raise SourceError("duplicate valid hour")
            found[key] = round(value, 2)
    if provider == MET and len(found) != 8:
        raise SourceError("incomplete first 24 hours")
    if provider != MET and len(found) < 38:
        raise SourceError("incomplete five-day forecast")
    return sorted(found.items())


def forecast(provider, station, now, key):
    point = dict(latitude=station["lat"], longitude=station["lon"])
    run = None
    if provider == OWM:
        raw = get("https://api.openweathermap.org/data/2.5/forecast", {
            "lat": point["latitude"], "lon": point["longitude"], "units": "metric", "appid": key,
        })
        points = [(datetime.fromtimestamp(x["dt"], UTC), x["main"]["temp"]) for x in raw["list"]]
    elif provider == MET:
        raw = get(MET_ENDPOINT, {"latitude": point["latitude"], "longitude": point["longitude"],
                                 "excludeParameterMetadata": "true"}, {"apikey": key})
        if raw.get("type") != "FeatureCollection" or len(raw["features"]) != 1:
            raise SourceError("unexpected Met Office point response")
        props = raw["features"][0]["properties"]
        points = [(parse(item["time"]), item.get("screenTemperature")) for item in props["timeSeries"]]
        run = parse(props["modelRunDate"]) if props.get("modelRunDate") else None
        if run and run > datetime.now(UTC):
            raise SourceError("future model run")
    else:
        base = now.replace(hour=(now.hour // 6) * 6, minute=0, second=0, microsecond=0)
        # Request a fixed model initialisation. Current run can be absent or partially available.
        for lag in (0, 6, 12, 18):
            run = base - timedelta(hours=lag)
            try:
                raw = get("https://single-runs-api.open-meteo.com/v1/forecast", {
                    **point, "models": "gfs_global", "run": run.strftime("%Y-%m-%dT%H:%M"),
                    "hourly": "temperature_2m", "forecast_days": 7, "timezone": "GMT",
                })
                if raw.get("utc_offset_seconds") != 0 or raw["hourly_units"]["temperature_2m"] != "°C":
                    raise SourceError("unexpected time or temperature units")
                hourly = raw["hourly"]
                points = [(parse(t), v) for t, v in zip(hourly["time"], hourly["temperature_2m"], strict=True)]
                future_points(points, datetime.now(UTC))
                break
            except SourceError:
                if lag == 18:
                    raise
    captured = datetime.now(UTC)
    return {"provider": provider, "station_id": station["climate_id"], "coordinates": point,
            "capture_utc": stamp(captured), "model_initialization_utc": stamp(run) if run else None,
            "provider_issue_utc": None, "units": "°C", "attribution": "Powered by Met Office data" if provider == MET else LABELS[provider], "data_license": LICENSES[provider],
            "content_license": "https://creativecommons.org/licenses/by-sa/4.0/" if provider == OWM else LICENSES[provider],
            "columns": ["valid_utc", "forecast_c"], "points": future_points(points, captured, provider)}


def observation_range(station, start, end):
    # GeoMet's temporal query indexes local station dates. Pad each UTC chunk
    # and select the precise UTC interval from returned UTC_DATE observations.
    buffer = timedelta(days=1)
    raw = get("https://api.weather.gc.ca/collections/climate-hourly/items", {
        "f": "json", "CLIMATE_IDENTIFIER": station["climate_id"], "limit": 1000,
        "datetime": f"{stamp(start-buffer)}/{stamp(end+buffer)}",
    })
    if raw.get("numberMatched", 0) > len(raw["features"]):
        raise SourceError("truncated station query")
    result = {}
    for item in raw["features"]:
        row = item["properties"]
        if row["CLIMATE_IDENTIFIER"] != station["climate_id"]:
            raise SourceError("mismatched station")
        valid = parse(row["UTC_DATE"])
        if start <= valid <= end and (temperature(row["TEMP"]) or row["TEMP"] is None):
            result[stamp(valid)] = [row["TEMP"], row.get("TEMP_FLAG")]
    return result


def update_observations(data, slug, station, now, first_capture):
    # Refresh the latest fortnight for revisions and advance through any missed period in bounded chunks.
    path = data / "observed" / (slug + ".json")
    obs = load(path, {})
    recent = now - timedelta(days=14)
    resume = parse(max(obs)) if obs else first_capture - timedelta(days=2)
    start = min(recent, resume).replace(minute=0, second=0, microsecond=0)
    while start <= now:
        end = min(now, start + timedelta(days=28) - timedelta(seconds=1))
        obs.update(observation_range(station, start, end))
        start = end + timedelta(seconds=1)
    if not obs:
        raise SourceError("station returned no observed hours")
    save(path, dict(sorted(obs.items())))
    return obs


def manifest(data, statuses, checked):
    receipts = []
    for path in sorted((data / "receipts").rglob("*.json")):
        doc = load(path)
        slug = next(s for s, st in STATIONS.items() if st["climate_id"] == doc["station_id"])
        receipts.append(dict(station=slug, provider=doc["provider"], capture=doc["capture_utc"],
                             count=len(doc["points"]), path=str(path.relative_to(data))))
    active = {key: label for key, label in LABELS.items() if key != MET or any(r["provider"] == key for r in receipts)}
    catalog = dict(checked=stamp(checked), stations=STATIONS, providers=active, status=statuses, receipts=receipts)
    catalog["first_capture"] = min((r["capture"] for r in receipts), default=None)
    catalog["last_capture"] = max((r["capture"] for r in receipts), default=None)
    catalog["forecast_points"] = sum(r["count"] for r in receipts)
    for slug, station in STATIONS.items():
        obs = load(data / "observed" / (slug + ".json"), {})
        for provider in active:
            selected = [(r, load(data / r["path"])) for r in receipts if r["station"] == slug and r["provider"] == provider]
            cells = scores(selected, obs, station["zone"], checked)
            save(data / "scores" / f"{slug}-{provider}.json", cells)
    save(data / "index.json", catalog)
    return catalog


def openweather_key():
    # Copying from a password manager can include a trailing line break.
    return os.environ.get("COOLCODE_OPENWEATHER_API_KEY", "").strip()


def main():
    now = datetime.now(UTC)
    slot = now.replace(hour=(now.hour // 6) * 6, minute=0, second=0, microsecond=0)
    credentials = {GFS: None, OWM: openweather_key(),
                   MET: os.environ.get("METOFFICE_GLOBAL_SPOT_API_KEY")}
    if output_path := os.environ.get("GITHUB_OUTPUT"):
        with open(output_path, "a") as output:
            print(f"slot={stamp(slot)}", file=output)
            print(f"openweather={str(bool(credentials[OWM])).lower()}", file=output)
            print(f"metoffice={str(bool(credentials[MET])).lower()}", file=output)
    statuses, fresh = {}, 0
    rejected = set()
    for slug, station in STATIONS.items():
        statuses[slug] = {}
        for provider, key in credentials.items():
            path = DATA / "receipts" / slot.strftime("%Y-%m") / f"{slot:%Y%m%dT%H}-{slug}-{provider}.json"
            if provider != GFS and not key:
                statuses[slug][provider] = f"Awaiting a configured {LABELS[provider]} feed."
                continue
            try:
                if not path.exists():
                    if provider in rejected:
                        statuses[slug][provider] = "The provider rejected access for this collection. No forecast was added."
                        continue
                    save(path, forecast(provider, station, now, key), exclusive=True)
                statuses[slug][provider] = "Captured for this six-hour window."
                fresh += 1
            except SourceError as exc:
                if key and str(exc) == "HTTP 401":
                    rejected.add(provider)
                    statuses[slug][provider] = "The provider rejected access for this collection. No forecast was added."
                    print(f"::warning::{LABELS[provider]} returned HTTP 401. Check key activation and forecast access.")
                else:
                    statuses[slug][provider] = f"Latest fetch unavailable ({exc}). Previous receipts are retained."
            except (KeyError, IndexError, TypeError, ValueError, OverflowError):
                statuses[slug][provider] = "Latest fetch unavailable. Previous receipts are retained."
        saved = sorted((DATA / "receipts").glob(f"*/*-{slug}-*.json"))
        first = parse(load(saved[0])["capture_utc"]) if saved else now
        try:
            update_observations(DATA, slug, station, now, first)
            statuses[slug]["observed"] = "Retrieved"
        except (SourceError, ValueError, KeyError):
            statuses[slug]["observed"] = "ECCC refresh unavailable. Showing the last saved readings."
    if not fresh:
        raise SystemExit("No forecast capture available for this window; preserving last deployment.")
    index = manifest(DATA, statuses, datetime.now(UTC))
    print(index["checked"], len(index["receipts"]), "archived station/provider receipts", statuses)


if __name__ == "__main__":
    main()

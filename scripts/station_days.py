"""Index a matched, near-noon NOAA example per airport and local date."""
from datetime import datetime, timedelta
from math import isfinite
from zoneinfo import ZoneInfo
import re


def instant(stamp):
    d = datetime.fromisoformat(stamp.replace('Z', '+00:00'))
    if d.utcoffset() != timedelta(0):
        raise ValueError('Expected a UTC timestamp')
    return d


def usable(value):
    return type(value) in (int, float) and isfinite(value)


def add_matches(index, slug, station, airport, observations, receipts, checked):
    identifier = station['climate_id']
    if (not re.fullmatch(r'[A-Z0-9]{7}', identifier) or identifier in index
            or not re.fullmatch(r'[a-z]+', slug)
            or airport and (not re.fullmatch('[A-Z]{4}', airport)
                            or any(s['icao'] == airport for s in index.values()))):
        raise ValueError('Ambiguous climate ID, airport code or station slug')
    zone = ZoneInfo(station['zone'])
    choices = {}
    for entry, doc in receipts:
        if (doc['station_id'] != identifier or doc['provider'] != 'noaa-gfs'
                or entry['capture'] != doc['capture_utc'] or entry['station'] != slug):
            raise ValueError('Station, provider or forecast date mismatch')
        start = instant(entry['capture'])
        for valid, forecast in doc['points']:
            obs = observations.get(valid)
            if not obs or not usable(obs[0]) or obs[1] or not usable(forecast):
                continue
            end = instant(valid)
            if not start < end <= checked or end - start > timedelta(days=5):
                continue
            local = end.astimezone(zone)
            day = local.date().isoformat()
            # Prefer the sample closest to local noon, then the earlier hour
            # and then the most recent forecast made before that hour.
            rank = (abs(local.hour*60 + local.minute - 720), end, -start.timestamp())
            if day not in choices or rank < choices[day][0]:
                choices[day] = (rank, [entry['capture'], valid])
    index[identifier] = dict(station=slug, name=station['name'], icao=airport, zone=station['zone'],
                            days={k: choices[k][1] for k in sorted(choices)})

from pathlib import Path
import unittest
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from station_days import add_matches, instant


class StationDays(unittest.TestCase):
    def test_closest_hour_then_latest_earlier_capture(self):
        index = {}
        station = dict(climate_id="8202251", zone="America/Halifax", name="Halifax")
        hours = ["2026-12-06T%02d:00:00Z" % h for h in (12, 15, 16, 18)]
        obs = {t: [0, "M" if i == 2 else ""] for i, t in enumerate(hours)}
        receipts = [(dict(capture=t, station="halifax"), dict(station_id="8202251", provider="noaa-gfs",
                     capture_utc=t, points=[[h, 0] for h in hours]))
                    for t in ["2026-12-06T10:00:00Z", "2026-12-06T14:00:00Z", hours[1]]]
        args = (index, "halifax", station, "CYHZ", obs, receipts, instant(hours[-1]))
        add_matches(*args)
        self.assertEqual(index['8202251']['days'], {"2026-12-06": ["2026-12-06T14:00:00Z", hours[1]]})
        with self.assertRaises(ValueError):
            add_matches(*args)

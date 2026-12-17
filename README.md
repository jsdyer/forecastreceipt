# Forecast Receipt

[Open Forecast Receipt](https://coolcode.ca/forecastreceipt/) to audit temperature forecasts at one airport in each Canadian province and territory. When the archive has a measured example among its saved revisions, the opening comparison shows the forecast and the thermometer reading for the same local hour. Follow the link to its timestamped receipts, or change the airport and forecast source. [Weather Archive](https://coolcode.ca/weatherarchive/) explores daily records and station normals.

<!-- coolcode:guide -->
Try Halifax Stanfield and compare one to five days ahead. Switch from the average size of a miss to warm or cold bias. Compare two seven-day windows or look for a particular time of day. Follow the same airport into Flight Weather where available.
Use the Met Office tab for the first 24 hours at a Canadian airport. The source picker gives each archive’s receipt count. Before the first score, the chart explains which forecast hour and airport observation are needed.
Choose a saved forecast and check how often it correctly predicted temperatures below freezing or another limit. Select Misses to see the forecast and thermometer reading for each hour.
Open an hour with a thermometer reading and choose Weather Archive to see that station’s daily high and low. When you arrive from a calendar date, the closest available reading to local noon is selected. Try Halifax Stanfield on December 6, 2026 at 11 a.m.
<!-- /coolcode:guide -->

## Station and local date links

[Try Halifax Stanfield on December 6, 2026](https://coolcode.ca/forecastreceipt/?station=halifax&climate=8202251&provider=noaa-gfs&on=2026-12-06#hour-panel). The link selects a single temperature forecast and the matching ECCC thermometer reading. Choose another hour to see its local calendar date in Weather Archive. Daily extremes and the hourly sample measure different things.

The build publishes `data/station-days.json` from the same scored archive. Schema 1 maps each ECCC climate ID to its station slug, time zone, name, optional verified ICAO code and local dates with [capture UTC, valid UTC] pairs. NOAA GFS samples need a prior capture within five days and a finite, unflagged ECCC reading by the check time. Rank by distance from local noon, then by earlier sample, then by latest eligible capture. Counts reconcile with the scored data during the build. The page validates the station, day, edition and underlying receipt before presenting a match. An old or incomplete link displays an explanation and leaves the archive browsable.

## UK Met Office forecasts at Canadian airports

Powered by Met Office data. The [Weather DataHub Global Spot API](https://datahub.metoffice.gov.uk/pricing/site-specific) supplies hourly site-specific temperatures. GitHub Actions reads `METOFFICE_GLOBAL_SPOT_API_KEY` for the `apikey` header. The collector calls `GET /sitespecific/v0/point/hourly` once per airport per six-hour window when a receipt is missing. Thirteen airports at four windows per day normally take 52 requests.

The archive samples `screenTemperature` at UTC hours divisible by three over the next 24 hours. Each complete airport receipt has eight future values. The point temperature is compared with the same ECCC station, valid hour and unflagged observed temperature as the other providers. The checked-in receipt preserves its source, model run when supplied, capture time and attribution. Historical accuracy starts with the first live capture. The source-specific receipt format can be reused in other airport weather tools. [Met Office licensing and attribution](https://datahub.metoffice.gov.uk/support/faqs).

## Accuracy charts

The opening chart limits lead to 24 hours. Compare local dates, months, lead days or local time blocks. Selecting a grouping clears the corresponding filter so every category can appear. Choose a narrower subset afterward. Use **Link to this chart** to share the airport, source, grouping, measure and filters. The chart draws on the latest edition each visit.

The week comparison ends on the latest matched local date in the selection. It pools individual errors in two adjacent seven-calendar-day windows and shows how many dates contributed. A missing day has no score. Coverage, repeated predictions, weather and incomplete days affect both windows. Two windows alone cannot establish an improvement in the model.

The offline build recomputes daily sums from saved receipts with the same eligibility rules as the monthly archive. It emits `data/daily/`, a summary page per airport and `sitemap.xml`. To add an airport, configure the collector and add its verified ICAO match to `CODES` in `scripts/airport_pages.py` if Flight Weather carries it. The link opens the public aviation archive at that airport. The temperature scores still use ECCC observations.

## Checking a temperature threshold

[See the Halifax miss at noon UTC](https://coolcode.ca/forecastreceipt/?station=halifax&provider=noaa-gfs&capture=2026-12-06T07%3A26%3A49Z&lead=1&limit=0&rule=below&cell=miss#threshold). In the first 24 hours of that GFS forecast, five of six sub-zero samples were predicted. Select an outcome, then a local time to see the saved forecasts for that hour. The summary counts paired samples every three hours, so it cannot detect changes between them or determine flight delays.

The browser groups exact unflagged readings and their forecasts by one elapsed day after capture, excluding the start and including the end. The Met Office covers only the first day. Below is strict and at or above includes the limit. The check runs locally. A shared URL identifies the airport, provider, capture time, day, limit, rule and selected result. Later updates to station readings may affect counts. Maintain the groups in `web/threshold.mjs` and the controls in `web/threshold-panel.mjs`.

## Reading a receipt

Each UTC six-hour window can add one immutable five-day receipt per station and provider. A new receipt saves up to 40 future temperatures at three-hour intervals. The slot name identifies the scheduled window, while the JSON records actual wall-clock capture time. It also records the exact GFS model initialization if supplied. The OpenWeather endpoint reports UTC valid times but omits a provider issue timestamp. All lead times therefore use capture to valid time, across both providers.

Langley Regional and Halifax Stanfield began on 19 November 2026. On 4 December the GFS archive added Calgary, Regina, Winnipeg, Toronto Pearson, Montréal–Trudeau, Greater Moncton, Charlottetown, St. John’s, Whitehorse, Yellowknife and Iqaluit. All Winnipeg observations in the forecast archive follow the November 2026 transition to [Manitoba Standard Time](https://www.manitoba.ca/timechange/). Local displays and grouping use UTC−5 even on systems with older time-zone data. Each airport represents one measuring site. The first receipt date is specific to the airport and provider. Earlier measured readings give station context. A receipt can earn its first score only after a valid hour passes and ECCC publishes that hour. Occasional outages and source delays can leave gaps. The archive never fills a missed capture with a later download. When assessing two providers, select each separately and compare their dates and counts.

- Signed bias is mean forecast minus observation. Positive bias indicates warm forecasts.
- Mean absolute error is the mean of the absolute differences, in degrees Celsius. Each eligible saved forecast counts separately, even when several receipts cover the same valid hour.
- A matched pair needs an exact UTC timestamp, a numerical ECCC temperature and an empty temperature flag. Flagged station values are displayed but excluded from scoring. Missing hours remain blank.
- Day 1 covers positive lead through 24 hours and each following bin covers the next 24 hours. Valid month and overnight (00–06), morning (06–12), afternoon (12–18) and evening (18–24) use the station’s local civil time.
- A revision compares two adjacent available receipts for the same station, forecast provider and valid UTC time. Filters apply to the newer receipt. The largest absolute change links to both original records; a tie uses one of the tied records.

The [station list](scripts/collect.py) uses the coordinates and climate IDs from ECCC hourly records. For this archive, [Langley](https://news.gov.bc.ca/releases/2026AG0013-000209) uses UTC−7 and [Calgary](https://www.alberta.ca/albertas-new-time-system-abt) and [Yellowknife](https://www.gov.nt.ca/en/newsroom/northwest-territories-ends-seasonal-time-change) use UTC−6 all year. These explicit offsets keep scores and local displays consistent on devices with older time-zone rules.

## Data and reuse

| Source | Role and terms |
| --- | --- |
| [OpenWeather 5 day / 3 hour forecast](https://openweathermap.org/api/forecast5) | [Weather data provided by OpenWeather](https://openweathermap.org/). The archive and generated airport summaries display the [required credit](https://openweathermap.org/faq) with a local copy of the provider logo. OpenWeather-derived content uses [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), under [section G of the provider terms](https://openweathermap.org/payload/api/files/file/OpenWeather_T%26C_of_sale.pdf). The OpenWeather forecast and derived verification database (when present) is offered under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Download the individual receipts, scores and station inputs from `web/data/` or clone this repository for the database. [Provider licensing](https://openweathermap.org/full-price#licenses). |
| [NOAA GFS via Open-Meteo Single Runs](https://open-meteo.com/en/docs/single-runs-api) | Independent model series offered under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Fixed model run, station-point extraction, rounded temperature and three-hour subsampling. This noncommercial pilot uses the [free API](https://open-meteo.com/en/terms). |
| [Environment and Climate Change Canada hourly station observations](https://api.weather.gc.ca/collections/climate-hourly) | Fields UTC_DATE, TEMP and TEMP_FLAG, with ECCC climate identifier verification. Contains information licensed under the [ECCC Data Services End-use Licence](https://eccc-msc.github.io/open-data/licence/readme_en/). Station measurements and a gridded forecast can represent different local conditions. |

## Update and operation

The main Pages workflow builds from saved files on push. On schedule (00:17, 06:17, 12:17, 18:17 UTC) or a manual main-branch dispatch, it also collects forecasts and observations, validates the site, commits data and deploys in the same run. A failed build leaves the previous deployment in place. Successful captures survive later source outages. Recent measurements are checked for revisions over a fourteen-day window, with a catch-up cursor after longer gaps. Source timestamps, source-specific availability and latest measured hour are visible in the app.

OpenWeather collection is opt-in. The collector trims pasted whitespace. If a provider rejects its key with HTTP 401, the collector stops further calls to that provider for the current run and tries again during the next scheduled collection. The receipt check still flags a missing window. To enable it, add a fresh key as the GitHub Actions repository secret `COOLCODE_OPENWEATHER_API_KEY`. The next scheduled capture picks it up. No key is needed for the NOAA/ECCC series. The collector reads credentials server-side, never logs a query URL and publishes no credentials. Visitors request static files from the site. They provide no location and make no weather API requests.

Run with Python 3.12+ and Node 24+. From the repository root:

```sh
python3 scripts/collect.py
node --test tests/*.test.mjs
python3 -m unittest discover -s tests -v
python3 scripts/build.py
python3 -m http.server 8000 --directory dist
```

The build and application tests also work offline with the committed archive. For the optional browser check, install `tests/browser-requirements.txt`, install Playwright Chromium, then run `python3 tests/browser_smoke.py`.

### Missed-capture alerts

Create a check at [Healthchecks.io](https://healthchecks.io/), select **Cron**, set the expression to `17 */6 * * *` in **UTC**, and allow 90 minutes of grace for GitHub scheduling delays. Enable your preferred notification channel. Copy the check’s complete ping URL into this repository under **Settings → Secrets and variables → Actions → New repository secret**, named `HEALTHCHECKS_PING_URL`. Keep the URL private. Run **Browser tool · Check and publish → Run workflow** on `main` once to test it.

A successful check means the saved Git revision on main contains a complete, indexed forecast for each configured airport in the collector’s six-hour UTC slot. It checks NOAA GFS and, when configured, OpenWeather and Met Office Global Spot. Reruns verify the existing receipts for that slot. A failed collection, push or verification sends a failure signal. A run that never starts produces a missed-run alert after grace. This check measures forecast capture. ECCC observation availability is reported separately in the tool. Without a ping URL, archive verification and publication still run.

<!-- schedule-reliability -->
## Schedule reliability

Public GitHub repositories can have scheduled workflows disabled after 60 days of inactivity. A separate weekly [schedule guard](.github/workflows/schedule-guard.yml) calls GitHub's enable-workflow API for an explicit list of refresh workflows and itself. It can restore workflows disabled for inactivity, preserves manually disabled workflows, and runs independently of collection failures.

This is an interim mitigation, not a scheduling guarantee: GitHub does not document active-workflow renewal as a permanent exemption, and scheduled runs can be delayed or dropped. The [independent Linux watchdog](https://github.com/jsdyer/jsdyer.github.io/tree/main/services/refresh-watchdog) now supplies a backup trigger for missed due runs and checks the published `data/index.json.checked` timestamp. The guard does not collect data, create dummy commits, or change source/check timestamps; successful collection and published data freshness still need monitoring.
<!-- /schedule-reliability -->

## Search metadata

The build emits a descriptive page title, canonical URL, social preview metadata and
static `WebApplication` JSON-LD for the free browser tool. The visible application
name stays unchanged. Edit the search title in `web/index.html`; application details
come from `tool.json`. No ratings or reviews are invented.

[Guide: compare a saved forecast with the actual temperature](https://coolcode.ca/field-notes/checking-a-weather-forecast/).

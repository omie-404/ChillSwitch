# ChillSwitch

ChillSwitch is a tourism crowd-intelligence demo that will recommend less crowded destinations when popular places get busy.

## Project status

- Phase 0: React and Vite project initialized.
- Phase 1: Basic responsive React app shell and Tailwind CSS configured.
- Phase 2: Interactive Leaflet map with 18 Delhi landmarks and OpenStreetMap tiles.
- Phase 3: Placeholder-derived crowd levels and a reusable travel-time estimate.
- Phase 4 backend: Visitor check-in API deployed to AWS in `ap-south-1`.
- Phase 5: All 18 destinations have visiting-hours provenance and a checked
  source URL. Verified, government-tourism-listed, unverified, and
  area-with-varying-hours records are distinguished.
- Phase 6: Pure JavaScript crowd estimator implemented and tested. It combines
  an estimated profile score with optional visitor reports and external signals.
- Phase 6 map integration: all 18 markers use the deterministic crowd engine
  with user-provided 24-hour profiles; the selected destination also blends its
  recent visitor reports when loaded.
- Phase 7: Pure JavaScript suitability checks support arrival time, verified
  opening hours, last entry, weekday closures, daylight requirements, and visit
  intent. Unknown hours and daylight requirements remain explicitly unknown.
- Phase 8: A deterministic recommendation engine filters by visit intent,
  excludes known-closed destinations, ranks up to three alternatives using
  estimated crowd and suitability, and explains each result.
- Phase 9: The existing Lambda handler has tested `/recommend` and `/state`
  routes that import the shared engine and read the simulation item from the
  existing `CheckIns` table. Both routes are deployed on the existing API.
  Recommendation crowd values remain user-provided estimates, not live
  occupancy measurements.
- Weather pipeline: deployed to AWS in `ap-south-1` with hourly EventBridge
  Scheduler sync (`chillswitch-weather-hourly`). It fetches an Open-Meteo
  forecast and applies a rain-at-arrival hard gate to outdoor destinations; it
  does not change crowd estimates.
- Routing prototype: optional browser location or a map-picked starting point,
  with a road route from the public OSRM demo service.
- Previous baseline load values are placeholders associated with Google Maps
  "Popular Times" observations; those observations and their collection date
  have not been verified.
- Map colours are hour-aware engine estimates from user-provided profiles and,
  for the selected place, recent reports; they are not live occupancy.
- OpenStreetMap requires visible attribution; the map credits OpenStreetMap contributors.
- Crowd information is labeled as an estimate, visitor report, or simulation;
  it is not presented as a verified headcount.

## Requirements

- Node.js and npm
- Git

## Run locally

From this folder, install dependencies:

```sh
npm install
```

Start the development server:

```sh
npm run dev
```

Open the local address printed in the terminal, usually `http://localhost:5173`.

## Useful commands

- `npm run dev` starts the local development server.
- `npm run build` checks and creates a production build in `dist`.
- `npm run lint` checks the JavaScript code.
- `npm test` tests crowd thresholds, travel-time calculations, route parsing,
  arrival suitability, recommendation ranking, Open-Meteo normalization,
  weather-at-arrival filtering, the check-in API, and backend route behavior.

The frontend uses React, Vite, Tailwind CSS, Leaflet, and React Leaflet. The map
uses OpenStreetMap tiles and requires an internet connection. OpenStreetMap
attribution is shown on the map, as required by its tile terms. Destination
names, types, capacities, coordinates, and baseline load values are from the
project reference dataset. The baseline load values are placeholders associated
with Google Maps "Popular Times" observations; no per-destination observation
records or collection date have been verified. Google describes Popular Times
as relative popularity for a place, not a count of visitors. The current map
uses the user-provided 24-hour estimates in
`src/data/hourlyCrowdProfiles.js`. It selects the current hour in the
`Asia/Kolkata` timezone and passes that score to the deterministic crowd engine.
The selected destination's recent visitor reports are blended when available.
These are hour-aware estimates, not measured crowd levels, headcounts, or live
sensor data. The profile author and basis are user-provided, not independently
verified; do not describe the hourly values as published historical data.

The reference capacities remain static metadata in
`src/data/destinations.js`; they do not determine the new hourly profile score.

The Phase 6 crowd engine is in `src/engine/crowd.js`; the hourly user-provided
profile dataset and Delhi-time helper are in `src/data/hourlyCrowdProfiles.js`.
Numeric weights,
crowd-level score mappings, score thresholds, and confidence thresholds are in
`src/config/weights.js`. Each map marker uses the user-provided score for the
current Delhi hour. The map legend shows the active hourly interval; a popup
shows the hourly profile score, combined estimate, confidence, contributing
inputs, and report freshness or availability. Visitor reports are not fetched
for all 18 places.

The initial profile/reports/external weights are 60%/30%/10%. If an input is
missing, the remaining weights are normalized so a missing signal is not
treated as zero. These are demo weights, not validated prediction parameters.
Report levels are mapped to score-band midpoints. Scores map to Green (0-24),
Yellow (25-49), Orange (50-74), and Red (75-100). Confidence reflects recent
report volume and agreement; profile-only estimates have low confidence.
Results and explanations are deterministic for the same inputs. The engine
estimates conditions; it does not calculate a measured visitor count.

## Phase 7 suitability checks

`src/engine/suitability.js` evaluates a destination at its estimated arrival
time. Call `getArrivalTime(departureTime, routeMinutes)` with a route duration
when one is available; schedule checks use Delhi local time. Only
operator-verified schedules with structured opening and closing times can
produce open, not-open-yet, or closed decisions. Unverified or tourism-listed
hours are flagged as "Hours not verified" and never treated as proof that a
place is open or closed. Known weekday closures and last-entry times are hard
gates. A listed public-holiday closure is disclosed as a limitation because a
verified holiday calendar is not yet available.

SunCalc calculates local sunrise and sunset without a network request. A
sunlight hard gate applies only when a destination explicitly has
`daylightRequirement: 'required'`; missing daylight metadata stays unknown
instead of being guessed. Category fit is a transparent score based on the
selected intent, with mappings and numeric weights in
`src/config/weights.js`.

## Phase 8 recommendations

`src/engine/recommendations.js` filters places by the selected intent and
returns up to three alternatives. It excludes places known to be closed at
their estimated arrival time. Each remaining result is marked `go_now`,
`go_later`, or `hours_unverified`; a place with unknown hours is never called
open. The engine does not promote or describe a known-closed place as an
alternative.

The deterministic ranking score is `0.4 * (100 - C) + 0.6 * S`, where `C` is
the estimated crowd score for the destination's Delhi-local arrival hour and
`S` is the Phase 7 category-fit suitability score. Both weights, the top-three
limit, and the threshold for a "low estimated crowd" explanation are in
`src/config/weights.js`. These are demo settings, not empirically validated
prediction weights. With an origin, driving time is a rough distance-based
estimate; callers can instead provide route durations. If a route duration is
provided, the engine uses it to calculate estimated arrival time.

By default, crowd scores come from the user-provided hourly profile and are
labeled as such. Callers may provide a crowd-score map to pass through other
estimated signals, such as a future combined crowd-engine score. Those values
must already correspond to each destination's estimated arrival time.

The map UI now loads the top three alternatives from the deployed
recommendation API after a starting point is selected. Visitors can filter by
peaceful, historical, shopping, or evening intent, see each result's status,
estimated arrival crowd, travel estimate, and explanation, then choose
"View route on map" to select the destination and request its road route.
Recommendations refresh when the origin, intent, or selected destination
changes. Crowd values remain user-provided hourly estimates, not live
occupancy.

## Backend recommendation and state routes

The deployed Lambda handler supports `GET /recommend` and `GET /state` while
keeping the existing `GET` and `POST /checkins` routes. `/recommend` requires
`originLat` and `originLng`; optional query parameters are `intent`,
`departureTime` (ISO date-time), and `excludeDestinationId`. It invokes the
same recommendation and suitability modules used by the frontend, packaged
from `src/` by `backend/deploy.ps1`. Crowd inputs remain the user-provided
hourly estimates; recommendations are not live occupancy readings.

`/state` reads the reserved `placeId = "__SIM__"` and `reportKey = "STATE"` item
from the existing `CheckIns` table. Before simulation controls create that
item, the route reports that the simulation is uninitialized instead of
inventing a stored virtual clock. `/recommend` then uses wall-clock time unless
an explicit departure time is supplied. When a virtual clock is present and
the request does not override it, recommendations use that clock.

The deployed API currently has `GET /recommend`, `GET /state`, and the existing
`GET` and `POST /checkins` methods. They use the existing HTTP API and Lambda.
No separate API, Lambda, or DynamoDB table was created. The AWS account's total
Lambda concurrency quota is ten, and AWS requires those executions to remain
unreserved. Lambda capacity is therefore shared with any other functions in the
account.

## Simulation controls

The control panel supports **Accelerate** (advance the virtual clock by one
hour), **Rush** (add 35 estimated crowd points to the selected destination, up
to 100, then add 15 points to the top alternative as simulated spillover and
re-rank), **Fog** (apply the configured suitability penalty to parks), and
**Reset** (clear scenarios and set the virtual clock to now). These changes
are clearly labeled as simulated and do not represent measured visitor counts
or weather.

The frontend and Lambda support `POST /simulation` and persist state in the
existing `CheckIns` table item used by `/state`. The route is deployed on the
existing API and has the same throttle as other routes.

## Hourly weather forecast

The local weather pipeline fetches Delhi's current conditions and two days of
hourly precipitation probability, precipitation amount, and weather codes from
[Open-Meteo](https://open-meteo.com/). It needs no API key. The scheduled job
stores one latest snapshot at `placeId = "__WEATHER__"` and
`reportKey = "DELHI"` in the existing `CheckIns` table. This snapshot is a
forecast, not a sensor reading or a crowd measurement.

At recommendation time, the deterministic engine checks the hourly forecast
bucket containing each destination's estimated arrival time. It excludes
destinations marked `weatherSensitive` when that hour has at least a 50% rain
probability or a WMO drizzle, rain, shower, or thunderstorm code. Other
destinations remain eligible. The response names excluded places and shows
their forecast condition and precipitation probability; it does not silently
change a score. A snapshot older than three hours,
an unavailable forecast, or a missing ETA hour is treated as unknown, not as
dry weather, and does not trigger a weather exclusion. Crowd estimates are
unchanged by weather.

The weather panel shows current conditions, the last successful sync time, and
Open-Meteo attribution. While the app is open, it refreshes `/state` every five
minutes and reloads recommendations when a newer weather snapshot is available.

**Deployed to AWS in `ap-south-1`.** The opt-in deployment command is:

```powershell
.\backend\deploy.ps1 -IncludeWeatherPipeline
```

It reuses the existing Lambda and table, updates the Lambda timeout to 15
seconds for the weather fetch, and creates one hourly EventBridge Scheduler
schedule (`chillswitch-weather-hourly`) plus a narrowly scoped IAM role
(`ChillSwitchWeatherSchedulerRole`) that can invoke that Lambda. The role
trust policy scopes `aws:SourceArn` to `schedule-group/default`. The
Lambda writes to the existing table; no new API, Lambda, or DynamoDB table is
created. Open-Meteo does not charge for this use. At one sync per hour, the
estimated incremental AWS cost is under US$0.01 per month at demo scale, before
any account-specific free-tier effects; confirm actual spend in AWS Billing.

To roll back only the weather pipeline after it is deployed, run
`.\backend\delete.ps1` and type `REMOVE WEATHER PIPELINE`. This removes the
hourly schedule and its invoke role, while keeping the existing Lambda, API,
table, check-in routes, recommendation routes, and last stored weather snapshot.
The old snapshot will be marked stale and won't filter recommendations.

Each destination includes `visitingHours` metadata: `hours`, known open/closed
days, last entry when the source explicitly states it, source URL, check date,
and notes. `verified` means the operator's official page states the schedule;
`source_listed` means Delhi Tourism lists it but its currentness or operator
confirmation is not established; `unverified` means no usable current schedule
was found; `varies` means the destination is a district or area without one
venue-wide schedule. Do not treat unknown fields as open, infer last entry from
closing time, or use `source_listed`, `unverified`, or `varies` as a confirmed
open/closed gate. Check the linked source again before relying on hours for a
specific visit. Sources were checked on 2026-12-19; pages that do not publish
their own update date may become stale.

The reported schedule for the National Rail Museum was not accepted as current:
the Delhi Tourism page also refers to renovation work in 2014. The Bangla Sahib
domain `banglasahib.org` was excluded after it served unrelated gambling spam;
only the Delhi Sikh Gurdwara Management Committee source is retained, and its
current visitor hours remain unverified. Dilli Haat's INA schedule is not
inferred from other Dilli Haat locations.

Map tiles use the OpenStreetMap Foundatio’s standard tile endpoint,
`https://tile.openstreetmap.org/{z}/{x}/{y}.png`, and keep the required visible
attribution. The public tile service is best-effort and has no service-level
guarantee.

Estimated driving time uses the Haversine distance between two supplied
coordinates, multiplied by an approximate Delhi traffic factor of 3 minutes
per kilometre. A minimum of 5 minutes applies between distinct locations.
This helper is not route-aware and should not be treated as a navigation ETA.

The route prototype can use browser location (with the visitor's permission) or
a start point selected on the map. Selecting a destination then requests a
driving route from `router.project-osrm.org`. The chosen start coordinates are
sent to that public service when the route is requested; ChillSwitch does not
save them. Route distance and duration are estimates from mapped roads, not
live traffic or navigation instructions. The public OSRM demo is best-effort,
may be unavailable, and is not a production service.

## Visitor check-in API

The backend accepts voluntary crowd-level reports for the 18 known destinations.
It stores the destination, selected crowd level, report time, a random report
key, and a 24-hour TTL. It does not collect a visitor account, name, or
location. DynamoDB TTL cleanup is asynchronous; reports older than one hour are
already excluded from summaries even if DynamoDB has not deleted them yet.

The summary endpoint counts reports from the previous 60 minutes. It only
returns a crowd level after at least three reports agree on a leading level.
Sparse reports return `insufficient_reports`; tied reports return
`mixed_reports`. These are crowdsourced signals, not measured visitor counts,
and anonymous reports can be inaccurate or manipulated. The API is unauthenticated
and uses low request throttles; it is a hackathon prototype, not a production
anti-abuse system.

The React app loads reports only for the selected destination and lets visitors
submit an optional crowd-level report. It shows when the latest report arrived,
and explicitly says when there are not enough recent reports or the reports are
mixed. The map uses a report-based color only for the selected destination
when the API has a clear signal; all other marker colors are labeled as example
baseline data. The API CORS settings allow the local Vite origins
`http://localhost:5173` and `http://127.0.0.1:5173`.

Endpoints:

- `POST /checkins` with JSON `{"placeId":"red-fort","crowdLevel":"Orange"}`
  submits one report.
- `GET /checkins?placeId=red-fort` returns the recent summary.
- Current API base URL:
  `https://3njt0g1045.execute-api.ap-south-1.amazonaws.com`

Deployment is restricted to the `ap-south-1` AWS region and the local origins
`http://localhost:5173` and `http://127.0.0.1:5173`. To deploy, configure the
AWS CLI v2 profile `chillswitch` using your own secure credentials, then run
from the project folder:

```powershell
.\backend\deploy.ps1
```

The deployment script reuses a compatible existing `CheckIns` table and stops
if its keys do not match `placeId` and `reportKey`. It enables TTL on
`expiresAt`. The Lambda role can write/query only that table and write logs only
to its own log group. Lambda logs are retained for seven days; API Gateway
throttles each route to 1 request per second with a burst of 2. CORS is limited
to the two local origins above.

To remove only the simulation endpoint while keeping recommendations and
check-ins working, run:

```powershell
.\backend\delete.ps1
```

Type `REMOVE SIMULATION ROUTE` when prompted. This removes only
`POST /simulation` and its Lambda invoke permission. The API, Lambda package,
table, role, logs, recommendation routes, and check-in routes remain in place.

To disable the entire recommendation and simulation API group instead, type
`REMOVE RECOMMENDATION ROUTES`. That option also removes `GET /recommend`,
`GET /state`, and the added `GetItem` table permission, while preserving the
check-in routes and shared AWS resources. AWS Budgets provide delayed alerts,
not a guaranteed hard spending cap; review actual usage in the AWS console.

Features will be added one phase at a time.

## ChillZones

The offline dataset in `src/data/chillZones.json` contains the six requested
venue names for each destination. The one-time Nominatim geocoder caches one
query per unique name in `src/data/chillZoneGeocodeCache.json`; unmatched names
are kept in the dataset for follow-up. Only found venues within 2.5 km appear
on the map. Missing coordinates are listed in
`src/data/chillZoneMissingCoordinates.csv` for manual completion. Distances are
straight-line; hours are not verified. The browser does not geocode venues at runtime. To refresh the data,
maintainers can run `node scripts/geocode-chill-zones.mjs`; it uses a bounded
Delhi viewbox, a descriptive User-Agent, and waits at least 1.1 seconds between
Nominatim requests. The map view dims and disables other destination markers,
draws the 2.5 km radius, and lists suggestions in distance order. OpenStreetMap
contributors receive visible map attribution.

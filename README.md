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
- Phase 6 map integration: all 18 markers use the deterministic crowd engine.
  The selected destination also blends its recent visitor reports when loaded.
- Routing prototype: optional browser location or a map-picked starting point,
  with a road route from the public OSRM demo service.
- Baseline load values are placeholders associated with Google Maps "Popular Times"
  observations; the observations and their collection date have not been verified.
- Map colours are engine-derived estimates from unverified profile inputs and,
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
  and the check-in API client.

The frontend uses React, Vite, Tailwind CSS, Leaflet, and React Leaflet. The map
uses OpenStreetMap tiles and requires an internet connection. OpenStreetMap
attribution is shown on the map, as required by its tile terms. Destination
names, types, capacities, coordinates, and baseline load values are from the
project reference dataset. The baseline load values are placeholders associated
with Google Maps "Popular Times" observations; no per-destination observation
records or collection date have been verified. Google describes Popular Times
as relative popularity for a place, not a count of visitors. Therefore the
current map levels are estimates from placeholder profile inputs, optionally
blended with recent reports for the selected place; they are not measured crowd
levels or occupancy. The internal percentage calculation is not displayed as
an occupancy percentage. Verified per-hour demand profiles are not available,
so these scores do not represent time-specific forecasts.

The reference capacities are static values in `src/data/destinations.js`.
Changing a capacity changes the illustrative profile score and resulting map
estimate; verify its source before treating it as factual.

The Phase 6 crowd engine is in `src/engine/crowd.js`; numeric weights,
crowd-level score mappings, score thresholds, and confidence thresholds are in
`src/config/weights.js`. Each map marker uses the destination's existing
baseline load-to-capacity ratio as an illustrative profile score from 0 to 100.
This is not a verified historical profile or a measured occupancy percentage.
When a destination is selected, its existing visitor-report summary is blended
into that place's estimate; visitor reports are not fetched for all 18 places.
The map popup shows the estimated index, confidence, contributing inputs, and
report freshness or availability.

The initial profile/reports/external weights are 60%/30%/10%. If an input is
missing, the remaining weights are normalized so a missing signal is not
treated as zero. These are demo weights, not validated prediction parameters.
Report levels are mapped to score-band midpoints. Scores map to Green (0-24),
Yellow (25-49), Orange (50-74), and Red (75-100). Confidence reflects recent
report volume and agreement; profile-only estimates have low confidence.
Results and explanations are deterministic for the same inputs. The engine
estimates conditions; it does not calculate a measured visitor count.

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

Map tiles use the OpenStreetMap Foundation’s standard tile endpoint,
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

To delete resources created by this deployment, run:

```powershell
.\backend\delete.ps1
```

The script asks for confirmation, deletes the API, Lambda, its log group, the
Lambda role and inline policy, and deletes `CheckIns` only if this deployment
created that table. It preserves any pre-existing table. AWS Budgets provide
delayed alerts, not a guaranteed hard spending cap; review current prices and
costs in the AWS console.

Features will be added one phase at a time.

# ChillSwitch ❄️

**Make winter trips easy.** That is to say, ChillSwitch is regularly your winter travel companion for discovering places, avoiding the busiest spots, and making the most of every outing; it brings destination discovery, crowd insights, weather updates, travel routes, and nearby food and stay options together on one interactive map, to a significant degree.

Remarkably, examine what is principally happening around you, find a further destination that is fitting your plans, and switch to one more spot when the day takes an unexpected turn, in many respects; and thus, planning the cosy evening, any sightseeing day, or one spontaneous winter getaway?

## A better way to plan your winter outing

- Explore winter favourites: Discover 18 Delhi destinations on an interactive map.
- Skip the rush: Check estimated crowd levels and recent visitor reports, then discover quieter alternatives nearby.
- Check the forecast: View current conditions and hourly forecasts before choosing an outdoor destination.
- Pick your winter mood: Browse recommendations for peaceful, historical, shopping, or evening plans.
- Know the way: Set your starting point, view a road route, and compare destination options.
- Find a place to warm up or wind down: Analyze ChillZones for nearby cafés, food spots, stays and other places around your destination, on the whole.
- Share a quick update: Submit a visitor check-in to contribute a recent crowd observation.
- Try changing conditions: Use Accelerate, Rush, Fog and Reset to see how diverse cases alter recommendations.

## Project status

- Responsive React and Vite application with Tailwind CSS.
- Interactive Leaflet map traiting 18 Delhi destinations and OpenStreetMap tiles.
- Stated separately, Shared JavaScript crowd-estimation, suitability and recommendation engines.
- AWS backend deployed in `ap-south-1`, with check-in, recommendation, state, and simulation routes.
- Hourly weather synchronisation applying Open-Meteo and Amazon EventBridge Scheduler.
- Most greatly, browser-based starting-point selection and road routing through the OSRM routing service.
- Destination visiting-hours data with source links and verification categories.
- ChillZones venue dataset with cached geocoding results and map-based discovery.

## ChillZones: make every stop part of the trip ☕

The best winter outings are leaving room for a good meal, a warm break, or an extra stop, broadly speaking. Along these dimensions, **ChillZones** brings nearby food spots, cafés, stays and other valuable places into the destination experience, so visitors can (in practice) plan more than just the primary attraction, in actual application.

The dataset in `src/data/chillZones.json` stores six venue suggestions for each destination. Viewed through this lens, venue coordinates are sustained in a local geocoding cache at `src/data/chillZoneGeocodeCache.json`, so the application can load venue locations without requesting in the browser.

When a destination is chosen, its ChillZones suggestions can appear on the map within a 2.5 km radius. In parallel with this, suggestions are ordered by straight-line distance. Also, what the map reveals is the surrounding domain to make nearby options easy to evaluate. Whether it is a quick coffee break, a meal after sightseeing, or a place to stay nearby, ChillZones is helping turn a destination visit into a more complete winter plan.

Maintainers can refresh the venue data with:

```sh
node scripts/geocode-chill-zones.mjs
```

The script is using a bounded Delhi viewbox, a descriptive User-Agent, and a pause between Nominatim requests, in real-world scenarios; indeed, OpenStreetMap contributors are credited on the map.

## Technology stack

- Frontend: React, Vite, Tailwind CSS
- Maps: Leaflet, React Leaflet, OpenStreetMap
- Backend: AWS Lambda, API Gateway, DynamoDB
- Scheduling: Amazon EventBridge Scheduler
- Weather: Open-Meteo
- Routing: OSRM public routing service
- Geocoding: Nominatim
- Testing: Project test suite covering crowd estimation, travel-time calculations, route parsing, suitability, recommendation ranking, weather handling, check-ins, and backend routes

## Requirements

- Node.js
- npm
- Git

## Run locally

Install dependencies:

```sh
npm install
```

Start the development server:

```sh
npm run dev
```

Open the local tackle printed in the terminal, typically `http://localhost:5173`.

## Useful commands

```sh
npm run dev      # Start the development server
npm run build    # Create a production build in dist
npm run lint     # Run the JavaScript linter
npm test         # Run the test suite
```

## Crowd intelligence

The crowd engine in `src/engine/crowd.js` is combining a destination's hourly profile with available visitor reports and external signals, in real-world scenarios; indeed, hourly profiles are, in essence, stored in `src/data/hourlyCrowdProfiles.js`, which is why also, the active interval is normally picked applying the `Asia/Kolkata` timezone, in actual application.

The default input weights are 60% hourly profile, 30% visitor reports, and 10% external signals. When an input is unavailable, the remaining weights are normalised. Under these conditions, crowd scores are showed employing four levels:

| Score | Level |
|---:|---|
| 0–24 | Green |
| 25–49 | Yellow |
| 50–74 | Orange |
| 75–100 | Red |

The map and destination details are identifying crowd information as an estimate, visitor report, or modeling, broadly speaking; a coherent finding for the same inputs is produced by the engine.

## Recommendations and destination suitability

The recommendation engine in `src/engine/recommendations.js` ranks destinations applying estimated crowd conditions and category suitability. Within this framework, its ranking formula is:

```text
score = 0.4 * (100 - crowdScore) + 0.6 * suitabilityScore
```

Recommendations are broadly filtered by visit intent and destination suitability; in turn, findings are labelled `go_now`, `go_later`, or `hours_unverified` to communicate their schedule status, in actual application; arrival time, schedule information, known weekday closures, last-entry details, and daylight requirements where the pertinent destination metadata is routinely available are gauged by the engine, on the whole.

Visitors can, in practice, choose peaceful, historical, shopping, or evening intent. Against this backdrop, what the interface shows is the recommended destination, estimated crowd at arrival, travel estimate, status and an explanation for the ranking, broadly speaking.

## Weather pipeline ️

The latest weather snapshot is being modified in the existing DynamoDB table by an hourly EventBridge Scheduler job, to a significant degree; indeed, current conditions and hourly forecast information from [Open-Meteo](https://open-meteo.com/) are retrieved by this weather pipeline, on the whole.

At recommendation time, the forecast is inspected for each individual destination's estimated arrival hour by the engine, to a significant degree; indeed, current conditions and the latest successful synchronisation time are laid out by the weather panel, helping visitors factor the forecast into the their plans, broadly speaking. In this broader context, weather-sensitive outdoor destinations are filtered when the forecast meets the configured rain conditions.

During rollout with, the weather pipeline can be encompassed:

```powershell
.\backend\deploy.ps1 -IncludeWeatherPipeline
```

## Scenario controls: when winter plans change

Winter plans can conceivably change with the crowd or the weather; thus, also, the simulation panel lets visitors study how recommendations respond to distinct conditions:

- Accelerate: Advance the virtual clock by one hour.
- Rush: Increase the picked destination's estimated crowd score, use modeled spillover to an alternative, and re-rank recommendations, on the whole.
- Fog: Employ the configured suitability adjustment to parks.
- Reset: Clear the active situation and return the virtual clock to the current time.

Simulation changes are labelled in the interface and reveal how the recommendation engine responds to diverse cases, in real-world scenarios.

## Backend API

The rolled out API is hosted in AWS `ap-south-1`:

```text
https://3njt0g1045.execute-api.ap-south-1.amazonaws.com
```

Available routes:

| Method | Route | Purpose |
|---|---|---|
| `GET` | `/checkins?placeId=red-fort` | Retrieve recent visitor-report summary |
| `POST` | `/checkins` | Submit a visitor crowd-level report |
| `GET` | `/recommend` | Retrieve ranked destination alternatives |
| `GET` | `/state` | Retrieve simulation and weather state |
| `POST` | `/simulation` | Update simulation state |

Example check-in request:

```json
{
  "placeId": "red-fort",
  "crowdLevel": "Orange"
}
```

`originLat` and `originLng` are accepted by the recommendation route, with optional `intent`, `departureTime`, and `excludeDestinationId` query parameters, in many respects.

## Deployment

Configure AWS CLI v2 with a profile named `chillswitch`, applying your own AWS credentials. From this perspective, from the project directory, run:

```powershell
.\backend\deploy.ps1
```

The weather pipeline can (to some degree) be encompassed with the rollout command shown above, so also, the deployment scripts apply the existing `CheckIns` DynamoDB table and Lambda/API resources, in many respects.

## Data and attribution

Destination reference data, hourly crowd profiles, visitor reports, weather forecasts, and mapped-road information are applied by ChillSwitch to support its recommendations, to a significant degree. Source links and a verification category are spanned by visiting-hours entries so visitors can spot the source status of schedule information, on the whole. Building on this observation, crowd displays are distinguishing projections, reports and modeled situations.

OpenStreetMap tiles are employed by the map and shows the needed attribution to OpenStreetMap contributors, in actual application. Weather data is supplied by Open-Meteo. Routing and venue geocoding use the OSRM and Nominatim public services respectively.

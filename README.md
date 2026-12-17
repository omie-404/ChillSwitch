# ChillSwitch

ChillSwitch is a tourism crowd-intelligence demo that will recommend less crowded destinations when popular places get busy.

## Project status

- Phase 0: React and Vite project initialized.
- Phase 1: Basic responsive React app shell and Tailwind CSS configured.
- Phase 2: Interactive Leaflet map with 18 Delhi landmarks and OpenStreetMap tiles.
- Phase 3: Placeholder-derived crowd levels and a reusable travel-time estimate.
- Routing prototype: optional browser location or a map-picked starting point,
  with a road route from the public OSRM demo service.
- Baseline load values are placeholders associated with Google Maps "Popular Times"
  observations; the observations and their collection date have not been verified.
- Map colours are example levels from unverified inputs, not live occupancy.
- OpenStreetMap requires visible attribution; the map credits OpenStreetMap contributors.
- Crowd information will be clearly identified as simulated unless verified as real-world information.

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
- `npm test` tests crowd thresholds, travel-time calculations, and route parsing.

The frontend uses React, Vite, Tailwind CSS, Leaflet, and React Leaflet. The map
uses OpenStreetMap tiles and requires an internet connection. OpenStreetMap
attribution is shown on the map, as required by its tile terms. Destination
names, types, capacities, coordinates, and baseline load values are from the
project reference dataset. The baseline load values are placeholders associated
with Google Maps "Popular Times" observations; no per-destination observation
records or collection date have been verified. Google describes Popular Times
as relative popularity for a place, not a count of visitors. Therefore the
current map levels are examples from placeholder inputs, not measured crowd
levels or occupancy. The internal percentage calculation is not displayed as
an occupancy percentage.

The reference capacities are static values in `src/data/destinations.js`.
Changing a capacity changes the example level produced by the demo calculation;
verify its source before treating it as factual.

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

Features will be added one phase at a time.

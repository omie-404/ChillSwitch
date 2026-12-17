# ChillSwitch

ChillSwitch is a tourism crowd-intelligence demo that will recommend less crowded destinations when popular places get busy.

## Project status

- Phase 0: React and Vite project initialized.
- Phase 1: Basic responsive React app shell and Tailwind CSS configured.
- Phase 2: Interactive Leaflet map with 18 Delhi landmarks and OpenStreetMap tiles.
- Phase 3: Baseline crowd percentages and levels, plus a reusable travel-time estimate.
- Baseline load values are placeholders associated with Google Maps "Popular Times"
  observations; the observations and their collection date have not been verified.
- The displayed crowd percentage and colour are baseline estimates, not live occupancy.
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
- `npm test` tests crowd thresholds and travel-time calculations.

The frontend uses React, Vite, Tailwind CSS, Leaflet, and React Leaflet. The map
uses OpenStreetMap tiles and requires an internet connection. OpenStreetMap
attribution is shown on the map, as required by its tile terms. Destination
names, types, capacities, coordinates, and baseline load values are from the
project reference dataset. The baseline load values are placeholders associated
with Google Maps "Popular Times" observations; no per-destination observation
records or collection date have been verified. They are not live data. Crowd
percentage is calculated as `baseLoad / capacity × 100` and grouped as Green
(under 40%), Yellow (40–59%), Orange (60–79%), or Red (80% and above). These
are reference estimates, not current visitor counts.

Estimated driving time uses the Haversine distance between two supplied
coordinates, multiplied by an approximate Delhi traffic factor of 3 minutes
per kilometre. A minimum of 5 minutes applies between distinct locations.
This estimate is not route-aware and should not be treated as a navigation ETA.

Features will be added one phase at a time.

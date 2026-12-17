# ChillSwitch

ChillSwitch is a tourism crowd-intelligence demo that will recommend less crowded destinations when popular places get busy.

## Project status

- Phase 0: React and Vite project initialized.
- Phase 1: Basic responsive React app shell and Tailwind CSS configured.
- Phase 2: Interactive Leaflet map with 18 Delhi landmarks and OpenStreetMap tiles.
- Crowd levels, calculations, and recommendations have not been implemented yet.
- Baseline load values are placeholders from Google Maps "Popular Times"
  observations; they are not live data and their source date still needs verification.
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

The frontend uses React, Vite, Tailwind CSS, Leaflet, and React Leaflet. The map
uses OpenStreetMap tiles and requires an internet connection. OpenStreetMap
attribution is shown on the map, as required by its tile terms. Destination
names, types, capacities, coordinates, and baseline load values are from the
project reference dataset. Baseline loads are placeholders based on Google
Maps "Popular Times" observations—not live data—and the source access date must
be verified before presenting those values as researched observations. Crowd
conditions are not shown or inferred in this phase.

Features will be added one phase at a time.

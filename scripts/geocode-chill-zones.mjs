import { readFile, writeFile } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { destinations } from '../src/data/destinations.js'
import { CHILL_ZONE_RADIUS_M, distanceBetweenMeters } from '../src/utils/chillZones.js'

const venuesByDestination = {
  'red-fort': ['Battalion 06', 'Haveli Dharampura – Lakhori', 'Rustom’s', 'MGM Club', 'Café Coffee Day – Daryaganj', 'Chor Bizarre'],
  'qutub-minar': ['Dramz Delhi', 'Cortasso Coffee & Bake House', 'Qla', 'Olive Bar & Kitchen', 'The Grammar Room', 'Aban by Thai High'],
  'humayuns-tomb': ['Café Lota', 'Indian Accent', 'Elan – The Lodhi', 'Cirrus 9 – The Oberoi', 'Machan', 'Rustom’s'],
  'india-gate': ['Gulati Restaurant', 'Pindi Restaurant', 'Have More', 'Ichiban', 'Mamagoto – Khan Market', 'Out of the Box – Khan Market'],
  'lotus-temple': ['Epicuria Food & Entertainment Hub', 'Berc’s – Nehru Place', 'Mainland China – Nehru Place', 'The Yellow Chilli – Nehru Place', 'Café Coffee Day – The Great Eastern Centre', 'Café Coffee Day – Dinar Bhavan'],
  akshardham: ['Haldira’s – Parsvnath Mall', 'Café Coffee Day – Parsvnath Mall', 'Premvati Food Court', 'Anandam – Mayur Vihar', 'Chawl’s – Mayur Vihar', 'Domin’s Pizza – Mayur Vihar'],
  'jama-masjid': ['Battalion 06', 'Rustom’s', 'MGM Club', 'Café Coffee Day – Daryaganj', 'Chor Bizarre', 'Gulati Restaurant'],
  'bangla-sahib': ['United Coffee House', 'The Big Chill Café', 'Warehouse Café', 'Connaught Place SOCIAL', 'Café Sandoz', 'Third Wave Coffee – Connaught Place'],
  'jantar-mantar': ['Mamagoto – Khan Market', 'Out of the Box – Khan Market', 'Fat Lul’s Café & Bar', 'KLAP', 'Machan', 'United Coffee House'],
  'raj-ghat': ['Rustom’s', 'MGM Club', 'Café Coffee Day – Daryaganj', 'Café Lota', 'Chor Bizarre', 'G SULTAN DHABA'],
  'lodhi-gardens': ['All American Diner – India Habitat Centre', 'Carnatic Cafe – Meherchand Market', 'Nun Kun – Meherchand Market', 'Indian Accent', 'Elan – The Lodhi', 'Perch Wine & Coffee Bar – Khan Market'],
  'hauz-khas': ['Greenr Café – Shahpur Jat', 'Spaced Out Café – Shahpur Jat', 'Game On Board – Sadhna Enclave', 'Electrobot Gaming Café – Shivalik', 'Jungle Jamboree – Select Citywalk', 'The Neon Bowl & Café – Select Citywalk'],
  'chandni-chowk': ['Battalion 06', 'Rustom’s', 'MGM Club', 'Café Coffee Day – Daryaganj', 'Chor Bizarre', 'Gulati Restaurant'],
  'connaught-place': ['Machan', 'Mamagoto – Khan Market', 'Out of the Box – Khan Market', 'Fat Lul’s Café & Bar', 'KLAP', 'Ichiban'],
  'dilli-haat': ['Carnatic Cafe – Meherchand Market', 'Nun Kun – Meherchand Market', 'All American Diner – India Habitat Centre', 'Perch Wine & Coffee Bar – Khan Market', 'Indian Accent', 'Elan – The Lodhi'],
  'national-museum': ['United Coffee House', 'The Big Chill Café', 'Warehouse Café', 'Connaught Place SOCIAL', 'Café Sandoz', 'Machan'],
  'garden-five-senses': ['Game On Board – Sadhna Enclave', 'Electrobot Gaming Café – Shivalik', 'The Neon Bowl & Café – Select Citywalk', 'Jungle Fury Café', 'Café Coffee Day – PSRI Hospital', 'Epicuria Food & Entertainment Hub'],
  'rail-museum': ['Immortal Gaming Café – Satya Niketan', 'Fig at Malcha', 'Café Coffee Day – BPCL Chanakyapuri', 'The Potbelly Rooftop Café', 'Diggin – Chanakyapuri', 'AMA Café – Majnu ka Tilla'],
}

const dataFile = new URL('../src/data/chillZones.json', import.meta.url)
const cacheFile = new URL('../src/data/chillZoneGeocodeCache.json', import.meta.url)
const exclusionsFile = new URL('../src/data/chillZoneExclusions.json', import.meta.url)
const cache = await readFile(cacheFile, 'utf8').then(JSON.parse).catch(() => ({}))
const destinationById = new Map(destinations.map((place) => [place.id, place]))
const uniqueVenues = [...new Set(Object.values(venuesByDestination).flat())]
const userAgent = 'ChillSwitch ChillZones offline geocoder (contact: chillswitch maintainers)'
const viewbox = '76.838,28.883,77.346,28.404'

for (const [index, venue] of uniqueVenues.entries()) {
  if (Object.hasOwn(cache, venue)) continue
  const params = new URLSearchParams({
    q: `${venue} Delhi`,
    countrycodes: 'in',
    viewbox,
    bounded: '1',
    limit: '3',
    format: 'jsonv2',
  })
  const response = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
    headers: { 'User-Agent': userAgent, Accept: 'application/json' },
  })
  if (!response.ok) throw new Error(`Nominatim failed for ${venue}: HTTP ${response.status}`)
  const found = await response.json()
  cache[venue] = found.map((item) => ({
    lat: Number(item.lat),
    lng: Number(item.lon),
    name: item.name ?? item.display_name.split(',')[0],
    type: item.type || item.category || 'venue',
    osmId: `${item.osm_type}/${item.osm_id}`,
    displayName: item.display_name,
  }))
  await writeFile(cacheFile, `${JSON.stringify(cache, null, 2)}\n`)
  console.log(`Geocoded ${index + 1}/${uniqueVenues.length}: ${venue} (${found.length} results)`)
  if (index < uniqueVenues.length - 1) await delay(1100)
}

const rows = []
for (const [destinationId, names] of Object.entries(venuesByDestination)) {
  const destination = destinationById.get(destinationId)
  if (!destination || names.length !== 6) throw new Error(`Expected six venues and a valid destination for ${destinationId}`)
  for (const name of names) {
    const matches = cache[name] ?? []
    const nearest = matches
      .map((place) => ({ ...place, distanceM: Math.round(distanceBetweenMeters(destination, place)) }))
      .sort((first, second) => first.distanceM - second.distanceM)[0]
    rows.push({
      destinationId,
      destinationName: destination.name,
      name,
      ...(nearest ? {
        lat: nearest.lat,
        lng: nearest.lng,
        type: nearest.type,
        osmId: nearest.osmId,
        distanceM: nearest.distanceM,
        locationStatus: 'found',
      } : {
        lat: null,
        lng: null,
        type: 'location not found',
        osmId: null,
        distanceM: null,
        locationStatus: 'location not found',
      }),
      source: 'OpenStreetMap Nominatim',
      verified: false,
    })
  }
}

if (rows.length !== 108 || rows.length === 0) throw new Error('Refusing to write incomplete or empty ChillZones data')
await writeFile(dataFile, `${JSON.stringify(rows, null, 2)}\n`)
await writeFile(exclusionsFile, '[]\n')

console.log('\nDestination | Venue | Distance (m) | Over 2.5 km | Not found')
console.log('---|---|---:|:---:|:---:')
for (const row of rows) {
  const distance = row.distanceM === null ? '—' : row.distanceM
  const overRadius = row.distanceM === null ? '—' : row.distanceM > CHILL_ZONE_RADIUS_M ? 'yes' : 'no'
  console.log(`${row.destinationName} | ${row.name} | ${distance} | ${overRadius} | ${row.locationStatus === 'location not found' ? 'yes' : 'no'}`)
}

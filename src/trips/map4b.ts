import outlineUrl from '../assets/maps/country-outlines.geojson?url'
import type { Phase4Item } from './phase4'

export type Coordinates = [lng: number, lat: number]
export type MapDay = { date: string; day: number }
export type Bounds = [west: number, south: number, east: number, north: number]
export type RoutePlace = { id: string; date: string; number: number; label: string; coordinates: Coordinates }
export type CountryShape = { type: 'Feature'; properties: { iso: string }; geometry: {
  type: 'Polygon' | 'MultiPolygon'; coordinates: Coordinates[][] | Coordinates[][][]
} }

export function validCoordinates(lng: unknown, lat: unknown): [number, number] | null {
  if (typeof lng !== 'number' || typeof lat !== 'number' || !Number.isFinite(lng) || !Number.isFinite(lat)
    || Math.abs(lng) > 180 || Math.abs(lat) > 90) return null
  return [lng, lat]
}

export function mapPlaces(items: readonly Phase4Item[], days: readonly MapDay[], selected: string): RoutePlace[] {
  const sorted = items.filter(item => item.type === 'place' && (!item.simple_proposal || validCoordinates(item.lng, item.lat))).slice().sort((a, b) =>
    (a.sort_order ?? Number.MAX_SAFE_INTEGER) - (b.sort_order ?? Number.MAX_SAFE_INTEGER) || a.id.localeCompare(b.id))
  return days.filter(day => !selected || selected === day.date).flatMap(day => {
    const dated = sorted.filter(item => item.day_date === day.date)
    const places = (selected ? dated : dated.slice(0, 1)).flatMap(item => {
      const coordinates = validCoordinates(item.lng, item.lat)
      return coordinates ? [{ id: item.id, date: day.date, label: item.location_name ?? item.place_label ?? item.title, coordinates }] : []
    })
    return places.map((place, index) =>
      ({ ...place, number: selected ? index + 1 : day.day }))
  })
}

function rings(feature: CountryShape): Coordinates[][] {
  return feature.geometry.type === 'Polygon' ? feature.geometry.coordinates as Coordinates[][]
    : (feature.geometry.coordinates as Coordinates[][][]).flat()
}

export function countryRings(shape: CountryShape | undefined): Coordinates[][] {
  return shape ? rings(shape) : []
}

export function getBounds(points: readonly Coordinates[], minimumSpan = .09): Bounds {
  if (!points.length) return [-180, -85, 180, 85]
  let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity
  for (const [lng, originalLat] of points) {
    const lat = Math.max(-85, Math.min(85, originalLat))
    west = Math.min(west, lng); east = Math.max(east, lng)
    south = Math.min(south, lat); north = Math.max(north, lat)
  }
  const horizontal = Math.max(0, minimumSpan - east + west) / 2
  const vertical = Math.max(0, minimumSpan - north + south) / 2
  return [Math.max(-180, west - horizontal), Math.max(-85, south - vertical),
    Math.min(180, east + horizontal), Math.min(85, north + vertical)]
}

export function routeBounds(places: readonly RoutePlace[], shape: CountryShape | undefined, all: boolean): Bounds {
  const points = places.map(place => place.coordinates)
  if (all) points.push(...countryRings(shape).flat())
  return getBounds(points.length ? points : countryRings(shape).flat(), all ? .15 : .045)
}

let cachedShapes: Promise<CountryShape[]> | undefined
export function loadShapes() {
  cachedShapes ??= fetch(outlineUrl).then(response => {
    if (!response.ok) throw new Error('Country outlines unavailable')
    return response.json() as Promise<{ features: CountryShape[] }>
  }).then(result => result.features).catch(error => {
    cachedShapes = undefined
    throw error
  })
  return cachedShapes
}

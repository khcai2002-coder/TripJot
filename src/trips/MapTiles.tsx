import { useEffect, useRef } from 'react'
import { Map, Marker, setWorkerUrl, type MapLayerMouseEvent } from 'maplibre-gl'
import type { Bounds, Coordinates, RoutePlace } from './map4b'
import 'maplibre-gl/dist/maplibre-gl.css'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'

// Vite hashes this same-origin module asset; MapLibre cannot infer its emitted name.
setWorkerUrl(workerUrl)

const style = 'https://tiles.openfreemap.org/styles/liberty'
type Props = {
  places: readonly RoutePlace[]; bounds: Bounds; language: 'zh' | 'en'; labels: readonly string[]
  onMarker: (place: RoutePlace) => void; onPicker?: (point: Coordinates) => void; onStatus: (status: boolean) => void
}

export default function MapTiles(props: Props) {
  const container = useRef<HTMLDivElement>(null)
  const latest = useRef(props)
  useEffect(() => { latest.current = props }, [props])
  useEffect(() => {
    const target = container.current
    if (!target) return
    let map: Map | undefined
    let disposed = false
    let failed = false
    let timeout: ReturnType<typeof setTimeout> | undefined
    let idleTimeout: ReturnType<typeof setTimeout> | undefined
    const markers: Marker[] = []
    const fail = () => {
      if (!disposed && !failed) {
        failed = true
        latest.current.onStatus(false)
      }
    }
    const { places, bounds, language, labels } = latest.current
    const [west, south, east, north] = bounds
    try {
      const mapInstance = new Map({
        container: target, style, attributionControl: false, renderWorldCopies: false,
        scrollZoom: false, boxZoom: false, dragRotate: false, touchPitch: false, fadeDuration: 0,
      })
      map = mapInstance
      timeout = setTimeout(fail, 13000)
      mapInstance.on('error', fail)
      mapInstance.on('click', (event: MapLayerMouseEvent) => {
        latest.current.onPicker?.([event.lngLat.wrap().lng, event.lngLat.lat])
      })
      mapInstance.once('load', () => {
        if (failed || disposed) return
        try {
          for (const layer of mapInstance.getStyle().layers) {
            if (layer.type === 'symbol' && layer.layout?.['text-field']) mapInstance.setLayoutProperty(layer.id, 'text-field',
              ['coalesce', ['get', 'name:' + language], ['get', 'name_' + language], ['get', 'name:latin'], ['get', 'name']])
          }
          if (places.length > 1) {
            mapInstance.addSource('trip-route', { type: 'geojson', data: { type: 'Feature',
              properties: {}, geometry: { type: 'LineString', coordinates: places.map(place => place.coordinates) } } })
            mapInstance.addLayer({ id: 'trip-dashes', type: 'line', source: 'trip-route',
              paint: { 'line-color': '#764629', 'line-width': 3, 'line-dasharray': [2, 2] } })
          }
          for (const [index, place] of places.entries()) {
            const button = document.createElement('button')
            button.type = 'button'
            button.className = 'route-map-marker route-map-tile-marker'
            button.textContent = String(place.number)
            button.setAttribute('aria-label', labels[index])
            // The visible map and its equivalent text list use the same callback.
            button.onclick = event => { event.stopPropagation(); latest.current.onMarker(place) }
            markers.push(new Marker({ element: button }).setLngLat(place.coordinates).addTo(mapInstance))
          }
          mapInstance.fitBounds([[west, south], [east, north]], { padding: 44, maxZoom: 13, duration: 0 })
          idleTimeout = setTimeout(fail, 7500)
          mapInstance.once('idle', () => {
            clearTimeout(timeout)
            clearTimeout(idleTimeout)
            if (!failed && !disposed) latest.current.onStatus(true)
          })
        } catch { fail() }
      })
    } catch { fail() }
    return () => {
      disposed = true
      clearTimeout(timeout)
      clearTimeout(idleTimeout)
      for (const marker of markers) marker.remove()
      map?.remove()
    }
    // The parent remounts this active map when its route, bounds, or language changes.
  }, [])
  return <div className="route-map-tiles" ref={container} />
}

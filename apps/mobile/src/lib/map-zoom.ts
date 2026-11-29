import type { LatLng, MapRegion } from '@/lib/map/live-map';

export type { MapRegion };

/**
 * A region that shows `latitudeDelta` degrees top to bottom on a screen with this
 * aspect ratio (width / height). The map grows whichever span is too small to fill
 * the screen, so a square region on a tall phone would show far more latitude than
 * asked for. Sizing the longitude to match keeps the latitude span as requested.
 */
export function regionFor(center: LatLng, latitudeDelta: number, aspect: number): MapRegion {
  // On a Mercator map, a degree of latitude is 1/cos(lat) times taller than a degree of longitude is wide.
  const cosLat = Math.max(0.1, Math.cos((center.latitude * Math.PI) / 180));
  return {
    latitude: center.latitude,
    longitude: center.longitude,
    latitudeDelta,
    longitudeDelta: Math.min(360, (latitudeDelta * aspect) / cosLat),
  };
}

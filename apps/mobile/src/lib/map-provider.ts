/**
 * Which map to draw (LOC-10 #265). Google's terms don't allow Google places on
 * another provider's map, so iOS draws Google Maps everywhere it can: every
 * development, preview and production build (app.config.ts adds the Google
 * Maps SDK). Expo Go on iOS has no Google Maps SDK, so it keeps Apple's map:
 * fine for development, never for testers (LOC-11 #266 moves previews to
 * development builds). Android's default map is already Google; web has its
 * own fallback.
 */
export function drawsGoogleMap({ os, inExpoGo }: { os: string; inExpoGo: boolean }): boolean {
  return os === 'ios' && !inExpoGo;
}

import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * app.json plus Google's map on iOS (LOC-10 #265). Google's terms don't allow
 * its places on another provider's map, so iOS builds draw Google Maps
 * (`PROVIDER_GOOGLE`, see src/lib/map-provider.ts).
 *
 * The iOS key comes from GOOGLE_MAPS_IOS_API_KEY: EAS env (development,
 * preview and production) for EAS builds, your shell or apps/mobile/.env for
 * a local development build. Never commit it. An EAS build without it fails
 * here rather than shipping a blank map. Locally, `expo start` for Expo Go
 * works without it (Expo Go draws Apple's map); a local development build
 * needs it.
 */
export default ({ config }: ConfigContext): ExpoConfig => googleMapsConfig(config as ExpoConfig, process.env);

export function googleMapsConfig(config: ExpoConfig, env: Record<string, string | undefined>): ExpoConfig {
  const key = env.GOOGLE_MAPS_IOS_API_KEY?.trim();
  if (!key && env.EAS_BUILD === 'true' && env.EAS_BUILD_PLATFORM !== 'android') {
    throw new Error(
      'GOOGLE_MAPS_IOS_API_KEY is not set for this EAS environment. iOS builds draw Google Maps (LOC-10), so add it in EAS env vars.',
    );
  }
  return {
    ...config,
    plugins: [...(config.plugins ?? []), ['react-native-maps', key ? { iosGoogleMapsApiKey: key } : {}]],
  };
}

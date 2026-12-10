import { Platform, Pressable, StyleSheet, Text, View, useColorScheme, type StyleProp, type ViewStyle } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { AttributionTokens } from '@/constants/attribution-tokens';
import { Spacing } from '@/constants/theme';
import { openInAppBrowser } from '@/lib/app-info';

const OSM_COPYRIGHT_URL = 'https://www.openstreetmap.org/copyright';
const GEOAPIFY_URL = 'https://www.geoapify.com/';

/** Whose places a list shows, for its credit */
export type PlaceSource = 'google' | 'geoapify';

/** The sources of these locations, for PlaceAttribution */
export function placeSources(locations: readonly ({ provider: string } | null | undefined)[]): PlaceSource[] {
  const sources = new Set<PlaceSource>();
  for (const location of locations) {
    if (location?.provider === 'google') sources.add('google');
    else if (location?.provider === 'geoapify' || location?.provider === 'mapbox') sources.add('geoapify');
  }
  return [...sources];
}

// Google's text attribution rules for Places content off a Google map
// (LOC-8 #263): "Google Maps", Roboto or the system sans-serif, regular
// weight, 12-16 sp, #5E5E5E on light or white on dark, never wrapped,
// translated or recased.
const { googleTextLight, googleTextDark, googleFontSize } = AttributionTokens;

/**
 * Google's credit for its place names and addresses wherever they show off a
 * Google map: place search results, place sheets, Saved > Places, buckets and
 * post pages. The text form, which Google's policy allows where space is
 * limited; Google prefers its logo where there's room (see
 * docs/architecture/locations.md).
 */
export function GoogleMapsCredit({ style }: { style?: StyleProp<ViewStyle> }) {
  const dark = useColorScheme() === 'dark';
  return (
    <View style={style} accessible accessibilityRole="text" accessibilityLabel="Google Maps">
      <Text
        numberOfLines={1}
        allowFontScaling={false}
        style={[styles.google, { color: dark ? googleTextDark : googleTextLight }]}>
        Google Maps
      </Text>
    </View>
  );
}

function GeoapifyCredit() {
  return (
    <>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel="Powered by Geoapify"
        hitSlop={Spacing.two}
        onPress={() => void openInAppBrowser(GEOAPIFY_URL)}>
        <AppText variant="caption" color="textSecondary">
          Powered by Geoapify
        </AppText>
      </Pressable>
      <AppText variant="caption" color="textSecondary">
        ·
      </AppText>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel="© OpenStreetMap contributors"
        hitSlop={Spacing.two}
        onPress={() => void openInAppBrowser(OSM_COPYRIGHT_URL)}>
        <AppText variant="caption" color="textSecondary">
          © OpenStreetMap contributors
        </AppText>
      </Pressable>
    </>
  );
}

/**
 * The credit each source's terms ask for where its places show: Google
 * (LOC-8 #263) for points of interest, Geoapify and OpenStreetMap (LOC-4
 * #217) for cities, countries and older places. Nothing when `sources` is
 * empty.
 */
export function PlaceAttribution({
  sources = ['geoapify'],
  style,
}: {
  sources?: readonly PlaceSource[];
  style?: StyleProp<ViewStyle>;
}) {
  if (sources.length === 0) return null;
  return (
    <View style={[styles.row, style]}>
      {sources.includes('google') ? <GoogleMapsCredit /> : null}
      {sources.includes('google') && sources.includes('geoapify') ? (
        <AppText variant="caption" color="textSecondary">
          ·
        </AppText>
      ) : null}
      {sources.includes('geoapify') ? <GeoapifyCredit /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one,
    paddingVertical: Spacing.two,
  },
  google: {
    fontFamily: Platform.select({ android: 'Roboto', default: undefined }),
    fontSize: googleFontSize,
    fontWeight: '400',
    fontStyle: 'normal',
  },
});

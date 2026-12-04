import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { Spacing } from '@/constants/theme';
import { openInAppBrowser } from '@/lib/app-info';

const OSM_COPYRIGHT_URL = 'https://www.openstreetmap.org/copyright';
const GEOAPIFY_URL = 'https://www.geoapify.com/';

/**
 * The credit Geoapify's terms and OpenStreetMap's license ask for wherever
 * their places show (LOC-4 #217): place search results and the map's places
 * from search.
 */
export function PlaceAttribution({ style }: { style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.row, style]}>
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
});

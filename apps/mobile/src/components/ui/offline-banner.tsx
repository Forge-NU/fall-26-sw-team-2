import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui/app-text';
import { Icon } from '@/components/icon';
import { Colors, Spacing } from '@/constants/theme';

/** A persistent status, not an error toast. Also available in the kit preview. */
export function OfflineBanner() {
  return (
    <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.banner}>
      <Icon name="alert-circle" color="neutral500" size={Spacing.five} />
      <AppText variant="footnote" color="textSecondary" style={styles.text}>
        You’re offline. Likes, saves and follows will sync when you’re back online.
      </AppText>
    </View>
  );
}
const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.two,
    backgroundColor: Colors.light.backgroundElement,
    paddingHorizontal: Spacing.three, paddingVertical: Spacing.two,
  },
  text: { flex: 1 },
});

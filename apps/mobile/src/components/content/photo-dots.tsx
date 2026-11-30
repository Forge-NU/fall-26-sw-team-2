import { StyleSheet, View } from 'react-native';

import { PostCardTokens } from '@/constants/post-card-tokens';
import { Radii } from '@/constants/theme';
import { photoDots } from '@/lib/photo-dots';

const T = PostCardTokens.dots;

/** Page dots for a post's photos (Figma "Media carousel dots"). Nothing for one photo. */
export function PhotoDots({ count, index }: { count: number; index: number }) {
  if (count < 2) return null;
  const { dots, active, more } = photoDots(count, index);
  return (
    <View
      style={styles.row}
      accessible
      accessibilityLabel={`Photo ${Math.min(index, count - 1) + 1} of ${count}`}
      accessibilityLiveRegion="polite">
      {Array.from({ length: dots }, (_, i) => {
        const small = more && i === dots - 1;
        return (
          <View
            key={i}
            style={[
              styles.dot,
              small && styles.more,
              i === active && styles.active,
            ]}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: T.gap },
  dot: { width: T.size, height: T.size, borderRadius: Radii.full, backgroundColor: T.inactive },
  more: { width: T.moreSize, height: T.moreSize },
  active: { width: T.activeWidth, height: T.size, backgroundColor: T.active },
});

import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { NotificationBell } from '@/components/notifications/notification-bell';
import { IconButton } from '@/components/ui/icon-button';
import { Material } from '@/components/ui/material';
import { BrandTokens } from '@/constants/brand-tokens';
import { Spacing, Theme } from '@/constants/theme';

// Width ÷ height of the "yuji" wordmark (Figma: Main Design File › Logo v2)
export const WORDMARK_ASPECT_RATIO = 1.218;

// The black "yuji" wordmark; `size` is its height
export function YujiLogo({ size = 26 }: { size?: number }) {
  return (
    <Image
      source={require('@/assets/images/yuji/wordmark.png')}
      style={{ width: size * WORDMARK_ASPECT_RATIO, height: size }}
      contentFit="contain"
      accessibilityLabel="Yuji"
    />
  );
}

// The header row's height, not counting `topInset`
export const YUJI_HEADER_HEIGHT = 60;

// The app icon tile: the white wordmark on the logo coral. Tops the auth and onboarding screens.
export function YujiAppIcon() {
  const { size, borderRadius, background, wordmarkHeight, wordmarkColor } = BrandTokens.appIcon;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel="Yuji"
      style={{ width: size, height: size, borderRadius, backgroundColor: background, alignItems: 'center', justifyContent: 'center' }}>
      <Image
        source={require('@/assets/images/yuji/wordmark.png')}
        style={{ width: wordmarkHeight * WORDMARK_ASPECT_RATIO, height: wordmarkHeight }}
        contentFit="contain"
        tintColor={wordmarkColor}
      />
    </View>
  );
}

export type YujiHeaderProps = {
  /** Shows a + next to the bell: the backup for when the Post tab can't open the sheet (#160 option B) */
  onPost?: () => void;
  /** Content has scrolled under the header: shows the frosted material and its hairline (FEED-01b) */
  scrolled?: boolean;
  /**
   * Extra space above the row, for a header that floats over a screen running
   * under the status bar: pass the top safe area so the material covers it too.
   */
  topInset?: number;
};

// The feed's nav header: the wordmark and the bell. Plain at the top of the
// page (FEED-01a), frosted once content scrolls under it (FEED-01b).
export function YujiHeader({ onPost, scrolled = false, topInset = 0 }: YujiHeaderProps) {
  const row = (
    <View style={styles.row}>
      <YujiLogo />
      <View style={styles.actions}>
        {onPost ? <IconButton icon="plus" accessibilityLabel="Post" onPress={onPost} /> : null}
        <NotificationBell />
      </View>
    </View>
  );
  const inset = topInset ? { paddingTop: topInset } : null;
  return scrolled ? (
    <Material edge="bottom" style={inset}>
      {row}
    </Material>
  ) : (
    <View style={[styles.plain, inset]}>{row}</View>
  );
}

const styles = StyleSheet.create({
  row: {
    height: YUJI_HEADER_HEIGHT,
    paddingHorizontal: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  plain: { backgroundColor: Theme.colors.background },
  // Lines the bell up with the gutter instead of the button's padding, like ScreenHeader
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    marginRight: -Spacing.two,
  },
});

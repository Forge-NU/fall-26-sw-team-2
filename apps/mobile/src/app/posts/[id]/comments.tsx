import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import type { NativeStackNavigationProp } from 'expo-router/native-stack';
import { useEffect, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CommentsView } from '@/components/comments/comments-view';
import { AppText } from '@/components/ui/app-text';
import { IconButton } from '@/components/ui/icon-button';
import { SheetTokens } from '@/constants/sheet-tokens';
import { Radii, Spacing, Theme } from '@/constants/theme';
import { useKeyboardInset } from '@/hooks/use-keyboard-inset';
import { visibleSheetHeight } from '@/lib/sheet-height';

const CLOSE = SheetTokens.grouped;
const DETENTS = SheetTokens.commentsDetents;

/**
 * A post's comments in a sheet over post detail (POST-03a to 03d). It opens at
 * half height, drags to full and closes by dragging down or with ✕ (see
 * `app/_layout.tsx`). Adding or deleting a comment patches the post's cached
 * `commentCount`, so the bubble under the sheet stays right.
 */
export default function PostCommentsSheet() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const navigation = useNavigation<NativeStackNavigationProp<Record<string, object | undefined>>>();
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const keyboardInset = useKeyboardInset();
  // The sheet opens at its first detent (sheetInitialDetentIndex: 0)
  const [detentIndex, setDetentIndex] = useState(0);
  const [layoutHeight, setLayoutHeight] = useState(0);

  useEffect(
    () => navigation.addListener('sheetDetentChange', (event) => setDetentIndex(event.data.index)),
    [navigation],
  );

  // At half height iOS can leave the content laid out full and cut off its
  // bottom half, which put the empty state and the composer out of view. So
  // fit the comments to the part that shows. With the keyboard up the sheet
  // resizes for it, and CommentsView pads the composer above it, as before.
  const visible = visibleSheetHeight({
    layoutHeight,
    detent: DETENTS[detentIndex] ?? 1,
    maxHeight: window.height - insets.top,
  });
  const fitted = keyboardInset === 0 && visible > 0 && visible < layoutHeight;

  return (
    <View style={styles.fill} onLayout={(event) => setLayoutHeight(event.nativeEvent.layout.height)}>
      <View style={fitted ? { height: visible } : styles.fill}>
        <CommentsView
          postId={id}
          header={
            <View style={styles.title}>
              <AppText variant="title" accessibilityRole="header">
                Comments
              </AppText>
              <IconButton
                icon="x"
                iconSize={CLOSE.closeGlyph}
                color="neutral500"
                accessibilityLabel="Close comments"
                onPress={() => router.back()}
                // A 32 point bg/subtle circle, with the 44 point tap area kept
                hitSlop={(CLOSE.closeTarget - CLOSE.closeButton) / 2}
                style={styles.close}
              />
            </View>
          }
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  // Clears the native grabber, like the Bottom sheet shell's title row
  title: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
    paddingTop: SheetTokens.paddingTop + Spacing.four,
    paddingHorizontal: SheetTokens.paddingHorizontal,
    paddingBottom: Spacing.three,
  },
  close: {
    width: CLOSE.closeButton,
    height: CLOSE.closeButton,
    minWidth: CLOSE.closeButton,
    minHeight: CLOSE.closeButton,
    padding: 0,
    borderRadius: Radii.full,
    backgroundColor: Theme.colors.backgroundElement,
  },
});

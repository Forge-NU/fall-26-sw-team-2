import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { CommentsView } from '@/components/comments/comments-view';
import { AppText } from '@/components/ui/app-text';
import { IconButton } from '@/components/ui/icon-button';
import { SheetTokens } from '@/constants/sheet-tokens';
import { Radii, Spacing, Theme } from '@/constants/theme';

const CLOSE = SheetTokens.grouped;

/**
 * A post's comments in a sheet over post detail (POST-03a to 03d). It opens at
 * half height, drags to full and closes by dragging down or with ✕ (see
 * `app/_layout.tsx`). Adding or deleting a comment patches the post's cached
 * `commentCount`, so the bubble under the sheet stays right.
 */
export default function PostCommentsSheet() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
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
  );
}

const styles = StyleSheet.create({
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

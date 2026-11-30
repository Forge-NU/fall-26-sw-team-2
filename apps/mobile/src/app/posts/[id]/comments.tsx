import { useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { CommentsView } from '@/components/comments/comments-view';
import { AppText } from '@/components/ui/app-text';
import { SheetTokens } from '@/constants/sheet-tokens';
import { Spacing } from '@/constants/theme';

/**
 * A post's comments in a sheet over post detail (POST-03a to 03d). It opens at
 * half height, drags to full and closes by dragging down (see `app/_layout.tsx`).
 * Adding or deleting a comment patches the post's cached `commentCount`, so the
 * bubble under the sheet stays right.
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
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  // Clears the native grabber, like the Bottom sheet shell's title row
  title: {
    paddingTop: SheetTokens.paddingTop + Spacing.four,
    paddingHorizontal: SheetTokens.paddingHorizontal,
    paddingBottom: Spacing.three,
  },
});

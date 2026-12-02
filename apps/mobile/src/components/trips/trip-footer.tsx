import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/button';
import { Material } from '@/components/ui/material';
import { Spacing } from '@/constants/theme';
import { TripPageTokens } from '@/constants/trip-page-tokens';
import type { TripTab } from '@/lib/trip-page';

const T = TripPageTokens.footer;

type TripFooterProps = {
  tab: TripTab;
  /** A draft with at least one post can be published */
  canPublish: boolean;
  onAddPost: () => void;
  onPublish: () => void;
  onLayout?: (event: LayoutChangeEvent) => void;
};

/**
 * The owner's buttons at the bottom of the trip page, frosted over the
 * content (Trip footer). Posts: Add post, plus Publish on a draft with posts.
 * Bucket: Publish only, since places come in from posts, search and the map.
 * Null when there's nothing to show.
 */
export function TripFooter({ tab, canPublish, onAddPost, onPublish, onLayout }: TripFooterProps) {
  const insets = useSafeAreaInsets();
  const addPost = tab === 'posts';
  if (!addPost && !canPublish) return null;

  return (
    <View onLayout={onLayout} style={styles.footer}>
      <Material edge="top" style={[styles.material, { paddingBottom: Math.max(insets.bottom, Spacing.three) }]}>
        <View style={styles.buttons}>
          {addPost ? (
            <Button
              title="Add post"
              variant={canPublish ? 'secondary' : 'primary'}
              onPress={onAddPost}
              style={styles.button}
            />
          ) : null}
          {canPublish ? <Button title="Publish" variant="primary" onPress={onPublish} style={styles.button} /> : null}
        </View>
      </Material>
    </View>
  );
}

const styles = StyleSheet.create({
  footer: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  material: { paddingTop: T.paddingTop, paddingHorizontal: Spacing.three },
  buttons: { flexDirection: 'row', gap: T.gap },
  button: { flex: 1 },
});

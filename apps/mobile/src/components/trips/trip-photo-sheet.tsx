import { FlatList, Modal, Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { MediaResponse, PostResponse } from 'shared-types';

import { Icon } from '@/components/icon';
import { AppText } from '@/components/ui/app-text';
import { EmptyState } from '@/components/ui/empty-state';
import { IconButton } from '@/components/ui/icon-button';
import { Media } from '@/components/ui/media';
import { ScreenHeader } from '@/components/ui/screen-header';
import { MaxContentWidth, Radii, Spacing, Theme } from '@/constants/theme';
import { IconSizes } from '@/constants/icon-tokens';

const COLUMNS = 3;

/** Every photo on the trip's posts, in trip order: the choices for the trip photo */
export function tripPhotos(posts: readonly PostResponse[]): MediaResponse[] {
  return posts.flatMap((post) => post.media.filter((media) => media.mediaType === 'image'));
}

export type TripPhotoSheetProps = {
  visible: boolean;
  photos: readonly MediaResponse[];
  /** The picked photo's id; null means the default (the first post's first photo) */
  selectedId: string | null;
  onSelect: (mediaId: string | null) => void;
  onClose: () => void;
};

/**
 * Picks the trip photo from the trip's own photos (#163). The first choice is
 * the default, which follows the first post's first photo as posts change.
 */
export function TripPhotoSheet({ visible, photos, selectedId, onSelect, onClose }: TripPhotoSheetProps) {
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width, MaxContentWidth) - Spacing.three * 2;
  const tile = (contentWidth - Spacing.two * (COLUMNS - 1)) / COLUMNS;

  if (!visible) return null;
  const pick = (mediaId: string | null) => {
    onSelect(mediaId);
    onClose();
  };

  return (
    <Modal
      visible
      animationType="slide"
      presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : 'fullScreen'}
      onRequestClose={onClose}>
      <SafeAreaView edges={Platform.OS === 'ios' ? ['bottom'] : ['top', 'bottom']} style={styles.sheet}>
        <View style={styles.content}>
          <ScreenHeader
            largeTitle
            title="Trip photo"
            right={<IconButton icon="x" variant="surface" accessibilityLabel="Close" onPress={onClose} />}
          />
          {photos.length === 0 ? (
            <EmptyState
              icon="image-outline"
              title="No photos yet"
              description="Add a post with a photo, then pick it here."
            />
          ) : (
            <FlatList
              data={photos}
              numColumns={COLUMNS}
              keyExtractor={(item) => item.id}
              columnWrapperStyle={styles.row}
              contentContainerStyle={styles.grid}
              ListHeaderComponent={
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: selectedId === null }}
                  onPress={() => pick(null)}
                  style={({ pressed }) => [styles.default, pressed && styles.pressed]}>
                  <View style={styles.defaultText}>
                    <AppText variant="headline">First photo</AppText>
                    <AppText variant="subhead" color="textSecondary">
                      Follows the first post&apos;s first photo
                    </AppText>
                  </View>
                  {selectedId === null ? <Icon name="check" size={IconSizes.action} color="coral500" /> : null}
                </Pressable>
              }
              renderItem={({ item, index }) => {
                const selected = item.id === selectedId;
                return (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Photo ${index + 1}`}
                    accessibilityState={{ selected }}
                    onPress={() => pick(item.id)}
                    style={({ pressed }) => [pressed && styles.pressed]}>
                    <Media seed={item.id} url={item.url} style={[styles.tile, { width: tile, height: tile }]} />
                    {selected ? (
                      <View style={styles.check}>
                        <Icon name="check" size={IconSizes.inline} color="white" />
                      </View>
                    ) : null}
                  </Pressable>
                );
              }}
            />
          )}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: Theme.colors.background },
  content: {
    flex: 1,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.three,
    gap: Spacing.three,
  },
  grid: { gap: Spacing.two, paddingBottom: Spacing.four },
  row: { gap: Spacing.two },
  default: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.twelve,
    padding: Spacing.three,
    marginBottom: Spacing.two,
    borderRadius: Radii.lg,
    backgroundColor: Theme.colors.card,
  },
  defaultText: { flex: 1 },
  tile: { borderRadius: Radii.sm },
  check: {
    position: 'absolute',
    top: Spacing.one,
    right: Spacing.one,
    width: Spacing.four,
    height: Spacing.four,
    borderRadius: Radii.full,
    backgroundColor: Theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.7 },
});

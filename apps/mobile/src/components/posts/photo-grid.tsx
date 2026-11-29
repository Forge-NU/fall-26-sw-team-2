import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { AppText } from '@/components/ui/app-text';
import { Media } from '@/components/ui/media';
import { PostTokens } from '@/constants/post-tokens';
import { Spacing, Theme } from '@/constants/theme';
import { IconSizes } from '@/constants/icon-tokens';

const G = PostTokens.grid;

export type GridPhoto = {
  uri: string;
  // Upload state, once the post is being sent (#156 item 3)
  state?: 'pending' | 'uploaded' | 'failed';
};

export type PhotoGridProps = {
  photos: GridPhoto[];
  max: number;
  adding?: boolean;
  disabled?: boolean;
  onAdd: () => void;
  onRemove: (index: number) => void;
};

/**
 * Picked photos in carousel order (CREATE-08). The first one is the post's
 * cover. While posting, each photo shows its own state: uploaded (green
 * check), uploading (spinner) or failed (red !), as in CREATE-09a and 09b.
 */
export function PhotoGrid({ photos, max, adding = false, disabled = false, onAdd, onRemove }: PhotoGridProps) {
  const [width, setWidth] = useState(0);
  const canAdd = photos.length < max && !disabled;
  const size = width > 0 ? (width - G.gap * (G.columns - 1)) / G.columns : 0;
  const cellSize = { width: size, height: size };

  return (
    <View style={styles.grid} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      {photos.map((photo, index) => (
        <View
          key={`${photo.uri}-${index}`}
          accessibilityLabel={`Photo ${index + 1}${index === 0 ? ', cover' : ''}${photo.state ? `, ${stateLabel(photo.state)}` : ''}`}
          style={[styles.cell, cellSize]}>
          <Media seed={photo.uri} url={photo.uri} style={StyleSheet.absoluteFill} />
          {photo.state === 'pending' ? <View style={styles.pendingScrim} /> : null}
          {index === 0 ? (
            <View style={styles.cover}>
              <AppText variant="caption" style={styles.coverText}>
                Cover
              </AppText>
            </View>
          ) : null}
          <Badge photo={photo} index={index} disabled={disabled} onRemove={onRemove} />
        </View>
      ))}
      {canAdd ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add photos"
          disabled={adding}
          onPress={onAdd}
          style={({ pressed }) => [styles.cell, cellSize, styles.add, pressed && styles.pressed]}>
          {adding ? (
            <ActivityIndicator color={Theme.colors.primary} />
          ) : (
            <>
              <Icon name="images" size={IconSizes.action} color="coral600" />
              <AppText variant="caption" style={styles.addText}>
                {photos.length === 0 ? 'Add photos' : 'Add more'}
              </AppText>
            </>
          )}
        </Pressable>
      ) : null}
    </View>
  );
}

function stateLabel(state: NonNullable<GridPhoto['state']>): string {
  return state === 'uploaded' ? 'uploaded' : state === 'failed' ? "couldn't upload" : 'uploading';
}

type BadgeProps = { photo: GridPhoto; index: number; disabled: boolean; onRemove: (index: number) => void };

// Top right of a photo: its upload state while posting, else the remove button
function Badge({ photo, index, disabled, onRemove }: BadgeProps) {
  if (photo.state === 'uploaded') {
    return (
      <View style={[styles.badge, styles.uploaded]}>
        <Icon name="check" size={IconSizes.badge} color="white" />
      </View>
    );
  }
  if (photo.state === 'failed') {
    return (
      <View style={[styles.badge, styles.failed]}>
        <Icon name="alert" size={IconSizes.badge} color="white" />
      </View>
    );
  }
  if (photo.state === 'pending') {
    return (
      <View style={[styles.badge, styles.remove]}>
        <ActivityIndicator size="small" color={Theme.colors.primary} />
      </View>
    );
  }
  if (disabled) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Remove photo ${index + 1}`}
      hitSlop={Spacing.two}
      onPress={() => onRemove(index)}
      style={[styles.badge, styles.remove]}>
      <Icon name="x" size={IconSizes.badge} color="black" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: G.gap },
  cell: {
    borderRadius: G.radius,
    overflow: 'hidden',
    backgroundColor: Theme.colors.backgroundElement,
  },
  pendingScrim: { ...StyleSheet.absoluteFill, backgroundColor: G.pendingScrim },
  cover: {
    position: 'absolute',
    left: G.badgeInset,
    bottom: G.badgeInset,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.half,
    borderRadius: Spacing.two,
    backgroundColor: G.coverBackground,
  },
  coverText: { color: G.coverText },
  badge: {
    position: 'absolute',
    top: G.badgeInset,
    right: G.badgeInset,
    width: G.badgeSize,
    height: G.badgeSize,
    borderRadius: G.badgeSize / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  remove: { backgroundColor: G.removeBackground },
  uploaded: { backgroundColor: G.uploaded },
  failed: { backgroundColor: G.failed },
  add: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: G.addBorder,
    backgroundColor: G.addBackground,
  },
  addText: { color: G.addText },
  pressed: { opacity: 0.7 },
});

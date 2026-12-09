import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

import {
  AvatarTokens,
  type AvatarSize,
} from '@/constants/avatar-tokens';
import { Typography } from '@/constants/typography';
import { imageCacheKey, imageSource } from '@/lib/image-source';

/** Up to two letters from a name: "Maya Patel" → "MP", "maya" → "M" */
export function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]!.toUpperCase())
    .join('');
}

// The Avatar component's Initials type: Headline at 40, Title at 64 and up,
// Caption on the small ones
function initialsStyle(diameter: number) {
  if (diameter >= 64) return Typography.title;
  if (diameter >= 40) return Typography.headline;
  return Typography.caption;
}

export type AvatarProps = {
  name?: string;
  uri?: string | null;
  size?: AvatarSize;
};

export function Avatar({
  name = '',
  uri,
  size = 'medium',
}: AvatarProps) {
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const dimensions = AvatarTokens.sizes[size];
  const imageUri = uri?.trim();
  const showImage = Boolean(imageUri && imageUri !== failedUri);
  const initials = initialsOf(name);

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={
        name.trim() ? `${name.trim()} avatar` : 'User avatar'
      }
      style={[
        styles.container,
        {
          width: dimensions.diameter,
          height: dimensions.diameter,
          borderRadius: dimensions.diameter / 2,
        },
      ]}>
      {showImage ? (
        <Image
          // The photo's lasting key, not its URL: a refresh re-signs the URL,
          // and remounting on that would flash the initials
          key={imageUri && (imageCacheKey(imageUri) ?? imageUri)}
          source={imageUri ? imageSource(imageUri) : undefined}
          resizeMode="cover"
          style={styles.image}
          onError={() => setFailedUri(imageUri ?? null)}
        />
      ) : size === 'compact' ? null : initials ? (
        // No photo: their initials, like the Avatar's Initials type in the wireframes
        <Text
          accessible={false}
          numberOfLines={1}
          style={[initialsStyle(dimensions.diameter), { color: AvatarTokens.iconColor }]}>
          {initials}
        </Text>
      ) : (
        <Ionicons
          name="person-outline"
          size={dimensions.diameter * 0.55}
          color={AvatarTokens.iconColor}
          accessible={false}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: AvatarTokens.background,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  image: {
    width: '100%',
    height: '100%',
  },
});

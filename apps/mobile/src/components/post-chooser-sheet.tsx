import { Pressable, StyleSheet, View } from 'react-native';

import { BottomSheet } from '@/components/bottom-sheet';
import { Icon, type IconName } from '@/components/icon';
import { AppText } from '@/components/ui/app-text';
import { PostChooserTokens as T } from '@/constants/post-chooser-tokens';
import { Spacing } from '@/constants/theme';
import { IconSizes } from '@/constants/icon-tokens';

type PostChooserSheetProps = {
  visible: boolean;
  onClose: () => void;
  onCreateTrip: () => void;
  onPostStory: () => void;
};

/** What the Post tab opens (CREATE-01): start a trip or post a story */
export function PostChooserSheet({ visible, onClose, onCreateTrip, onPostStory }: PostChooserSheetProps) {
  return (
    <BottomSheet visible={visible} onClose={onClose} title="Post" subtitle="Plan a new trip or share a moment.">
      <View style={styles.options}>
        <PostOption label="Create trip" icon="route" tone="trip" onPress={onCreateTrip} />
        <PostOption label="Post story" icon="images" tone="story" onPress={onPostStory} />
      </View>
    </BottomSheet>
  );
}

function PostOption({
  label,
  icon,
  tone,
  onPress,
}: {
  label: string;
  icon: IconName;
  tone: 'trip' | 'story';
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.option, pressed && styles.pressed]}>
      <View style={[styles.symbol, { backgroundColor: T[tone].background }]}>
        <Icon name={icon} size={T.iconSize} color={T[tone].icon} />
      </View>
      <AppText variant="headline" style={styles.label}>
        {label}
      </AppText>
      <Icon name="chevron-right" size={IconSizes.accessory} color="placeholderGray" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  options: { gap: Spacing.twelve, paddingBottom: Spacing.two },
  option: {
    minHeight: T.optionMinHeight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.twelve,
    paddingHorizontal: Spacing.three,
    borderRadius: T.optionRadius,
    backgroundColor: T.optionBackground,
  },
  pressed: { opacity: 0.7 },
  symbol: {
    width: T.symbolSize,
    height: T.symbolSize,
    borderRadius: T.symbolRadius,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { flex: 1 },
});

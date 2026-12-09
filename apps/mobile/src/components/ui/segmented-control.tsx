import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { Icon, type IconName } from '@/components/icon';
import { SegmentedTokens as T } from '@/constants/segmented-tokens';
import { useGlide } from '@/hooks/use-glide';
import { selection } from '@/lib/haptics';

export type Segment<K extends string> = { key: K; label: string; leadingIcon?: IconName };

export type SegmentedControlProps<K extends string> = {
  segments: readonly Segment<K>[];
  value: K;
  onChange: (key: K) => void;
  accessibilityLabel?: string;
  /** default: the iOS control. pill: round, gray unselected labels (Sign in | Create account). */
  shape?: 'default' | 'pill';
};

/**
 * The iOS-style segmented control: two to five segments on a gray track, the
 * selected one raised in white. The raised piece glides to a new segment with
 * a small overshoot. The trip page's Posts | Bucket and the search scopes.
 */
export function SegmentedControl<K extends string>({ segments, value, onChange, accessibilityLabel, shape = 'default' }: SegmentedControlProps<K>) {
  const pill = shape === 'pill';
  const padding = pill ? T.pill.padding : T.padding;
  const [trackWidth, setTrackWidth] = useState(0);
  const index = Math.max(0, segments.findIndex((segment) => segment.key === value));
  const segmentWidth = trackWidth > 0 ? (trackWidth - padding * 2) / segments.length : 0;

  const thumbStyle = useGlide(index, segmentWidth);
  const placed = segmentWidth > 0;

  return (
    <View
      style={[styles.track, pill && styles.pillTrack]}
      onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}>
      {placed ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.thumb,
            pill && styles.pillSegment,
            pill ? styles.pillSelected : styles.selected,
            { top: padding, bottom: padding, left: padding, width: segmentWidth },
            thumbStyle,
          ]}
        />
      ) : null}
      {segments.map((segment) => {
        const selected = segment.key === value;
        return (
          <Pressable
            key={segment.key}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => {
              if (selected) return;
              selection();
              onChange(segment.key);
            }}
            style={[
              styles.segment,
              pill && styles.pillSegment,
              // Until the track is measured the selected segment draws its own raised piece
              selected && !placed && (pill ? styles.pillSelected : styles.selected),
            ]}>
            {segment.leadingIcon ? <Icon name={segment.leadingIcon} size={T.iconSize} color="black" /> : null}
            <Text style={[T.typography, styles.label, pill && !selected && styles.pillLabel]} numberOfLines={1}>
              {segment.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    minHeight: T.height,
    flexDirection: 'row',
    padding: T.padding,
    borderRadius: T.borderRadius,
    backgroundColor: T.track,
  },
  segment: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: T.gap,
    borderRadius: T.segmentRadius,
  },
  thumb: { position: 'absolute', borderRadius: T.segmentRadius },
  selected: { backgroundColor: T.selected, ...T.shadow },
  label: { color: T.text },
  pillTrack: { minHeight: T.pill.height, padding: T.pill.padding, borderRadius: T.pill.borderRadius },
  pillSegment: { borderRadius: T.pill.borderRadius },
  pillSelected: { backgroundColor: T.selected, ...T.pill.shadow },
  pillLabel: { color: T.pill.textUnselected },
});

import { memo, useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Marker } from 'react-native-maps';

import { Icon } from '@/components/icon';
import { AppText } from '@/components/ui/app-text';
import { MapTokens } from '@/constants/map-tokens';
import { ShadowTokens } from '@/constants/shadow-tokens';
import { Colors, Radii, Spacing } from '@/constants/theme';

const P = MapTokens.pin;

export type PinKind =
  /** Coral bubble with the star and the average, under the place name */
  | { kind: 'rated'; name: string; rating: number }
  /** Coral dot under the name: no ratings yet, a dropped pin, or a place not on Yuji yet */
  | { kind: 'unrated'; name: string }
  /** Zoomed out: how many places, tap to zoom in */
  | { kind: 'cluster'; count: number }
  /** The tapped place, under its open sheet */
  | { kind: 'selected'; name: string };

type Props = {
  id: string;
  coordinate: { latitude: number; longitude: number };
  pin: PinKind;
  accessibilityLabel: string;
  onPress: (id: string) => void;
};

// Fixed frame sizes, so the pin's tip (or a dot's center) lands exactly on the
// coordinate and the whole pin is one tap target
function frameFor(pin: PinKind): { width: number; height: number; anchorY: number } {
  const labelled = P.labelHeight + P.labelGap;
  switch (pin.kind) {
    case 'rated':
      return { width: P.frameWidth, height: P.padding * 2 + labelled + P.bubbleHeight + P.tailHeight, anchorY: 1 };
    case 'unrated': {
      const height = P.padding * 2 + labelled + P.dot;
      // The dot's center sits on the coordinate
      return { width: P.frameWidth, height, anchorY: (height - P.padding - P.dot / 2) / height };
    }
    case 'cluster':
      return { width: P.cluster + P.padding * 2, height: P.cluster + P.padding * 2, anchorY: 0.5 };
    case 'selected':
      return { width: P.selectedDot + P.padding * 2, height: P.selectedDot + P.padding * 2, anchorY: 0.5 };
  }
}

function MapPinBase({ id, coordinate, pin, accessibilityLabel, onPress }: Props) {
  const { width, height, anchorY } = frameFor(pin);

  // Android snapshots custom marker views. Track changes briefly after a visual
  // change, then stop so pins don't re-render on every frame.
  const viewKey = JSON.stringify(pin);
  const [settledKey, setSettledKey] = useState<string | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setSettledKey(viewKey), 500);
    return () => clearTimeout(t);
  }, [viewKey]);

  let body: ReactNode;
  switch (pin.kind) {
    case 'rated':
      body = (
        <>
          <Label name={pin.name} />
          <View style={styles.bubble}>
            <Icon name="star" size={P.starSize} color="white" />
            <AppText variant="label" color="onAccent" allowFontScaling={false}>
              {pin.rating.toFixed(1)}
            </AppText>
          </View>
          <View style={styles.tail} />
        </>
      );
      break;
    case 'unrated':
      body = (
        <>
          <Label name={pin.name} />
          <Dot size={P.dot} />
        </>
      );
      break;
    case 'cluster':
      body = (
        <View style={styles.cluster}>
          <AppText variant="label" color="onAccent" allowFontScaling={false}>
            {pin.count}
          </AppText>
        </View>
      );
      break;
    case 'selected':
      body = <Dot size={P.selectedDot} />;
      break;
  }

  return (
    <Marker
      coordinate={coordinate}
      anchor={{ x: 0.5, y: anchorY }} // Google Maps
      centerOffset={{ x: 0, y: -height * (anchorY - 0.5) }} // Apple Maps: the same, as an offset from the center
      stopPropagation
      tracksViewChanges={settledKey !== viewKey}
      zIndex={pin.kind === 'selected' ? 1000 : pin.kind === 'cluster' ? 10 : 1}
      onPress={() => onPress(id)}
      accessibilityLabel={accessibilityLabel}>
      {/* collapsable={false}: this wrapper only has layout styles, so React Native would
          otherwise flatten it away and the map would size the marker to its first child */}
      <View collapsable={false} style={[styles.frame, { width, height }]}>
        {body}
      </View>
    </Marker>
  );
}

export const MapPin = memo(MapPinBase);

function Label({ name }: { name: string }) {
  return (
    // Fixed size: the marker's frame doesn't grow with Dynamic Type
    <AppText variant="caption" allowFontScaling={false} numberOfLines={1} style={styles.label}>
      {name}
    </AppText>
  );
}

function Dot({ size }: { size: number }) {
  return (
    <View style={[styles.dot, { width: size, height: size, borderRadius: size / 2 }]}>
      <View style={styles.dotInner} />
    </View>
  );
}

const coral = Colors.light.primary;
const white = Colors.light.onAccent;

const styles = StyleSheet.create({
  frame: { alignItems: 'center', justifyContent: 'flex-end', padding: P.padding },
  label: {
    height: P.labelHeight,
    maxWidth: P.frameWidth - Spacing.two,
    marginBottom: P.labelGap,
    textShadowColor: P.halo,
    textShadowRadius: Spacing.one,
    textShadowOffset: { width: 0, height: 0 },
  },
  bubble: {
    height: P.bubbleHeight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    paddingLeft: P.bubblePaddingLeft,
    paddingRight: P.bubblePaddingRight,
    borderRadius: Radii.full,
    backgroundColor: coral,
    ...ShadowTokens.floating,
  },
  // A square turned 45°, half hidden under the bubble
  tail: {
    width: P.tailWidth,
    height: P.tailWidth,
    marginTop: -P.tailWidth / 2 - 1,
    marginBottom: P.tailHeight - P.tailWidth / 2 - 1,
    transform: [{ rotate: '45deg' }],
    backgroundColor: coral,
  },
  dot: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: P.dotBorder,
    borderColor: white,
    backgroundColor: coral,
    ...ShadowTokens.floating,
  },
  dotInner: { width: P.dotInner, height: P.dotInner, borderRadius: Radii.full, backgroundColor: white },
  cluster: {
    width: P.cluster,
    height: P.cluster,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radii.full,
    borderWidth: P.dotBorder,
    borderColor: white,
    backgroundColor: coral,
    ...ShadowTokens.floating,
  },
});

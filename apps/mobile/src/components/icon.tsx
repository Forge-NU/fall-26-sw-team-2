import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';

import { Palette } from '@/constants/theme';

type IoniconName = ComponentProps<typeof Ionicons>['name'];

// App icon names mapped to Ionicons, the icon set UI-1 uses (Avatar, EmptyState).
// Names describe the meaning, so screens don't change if the icon set does.
const Icons = {
  'alert-circle': { glyph: 'alert-circle' },
  alert: { glyph: 'alert' },
  'arrow-left': { glyph: 'arrow-back' },
  'arrow-right': { glyph: 'arrow-forward' },
  // Ionicons has no plain diagonal arrow, so the forward arrow is turned 45°.
  'arrow-up-right': { glyph: 'arrow-forward', rotate: '-45deg' },
  // Blocked accounts (PROF-09a)
  ban: { glyph: 'ban-outline' },
  bed: { glyph: 'bed-outline' },
  'badge-check': { glyph: 'checkmark-circle-outline' },
  bell: { glyph: 'notifications-outline' },
  bookmark: { glyph: 'bookmark-outline' },
  'bookmark-filled': { glyph: 'bookmark' },
  calendar: { glyph: 'calendar-outline' },
  'calendar-days': { glyph: 'calendar-number-outline' },
  camera: { glyph: 'camera-outline' },
  check: { glyph: 'checkmark' },
  'chevron-down': { glyph: 'chevron-down' },
  'chevron-left': { glyph: 'chevron-back' },
  'chevron-right': { glyph: 'chevron-forward' },
  'chevron-up': { glyph: 'chevron-up' },
  'circle-check': { glyph: 'checkmark-circle' },
  'circle-minus': { glyph: 'remove-circle-outline' },
  'close-circle': { glyph: 'close-circle' },
  'cloud-offline': { glyph: 'cloud-offline-outline' },
  edit: { glyph: 'create-outline' },
  ellipsis: { glyph: 'ellipsis-horizontal' },
  eye: { glyph: 'eye-outline' },
  'file-text': { glyph: 'document-text-outline' },
  heart: { glyph: 'heart-outline' },
  globe: { glyph: 'earth-outline' },
  'heart-filled': { glyph: 'heart' },
  house: { glyph: 'home-outline' },
  image: { glyph: 'image-outline' },
  'log-out': { glyph: 'log-out-outline' },
  images: { glyph: 'images-outline' },
  info: { glyph: 'information-circle-outline' },
  'info-filled': { glyph: 'information-circle' },
  // A post with more than one photo, on its grid tile
  'multiple-photos': { glyph: 'images' },
  lock: { glyph: 'lock-closed-outline' },
  map: { glyph: 'map-outline' },
  'map-pin': { glyph: 'location-outline' },
  'message-circle': { glyph: 'chatbubble-outline' },
  music: { glyph: 'musical-notes-outline' },
  navigate: { glyph: 'navigate' },
  options: { glyph: 'options-outline' },
  pencil: { glyph: 'pencil-outline' },
  play: { glyph: 'play' },
  plus: { glyph: 'add' },
  route: { glyph: 'trail-sign-outline' },
  search: { glyph: 'search-outline' },
  share: { glyph: 'share-outline' },
  send: { glyph: 'paper-plane-outline' },
  settings: { glyph: 'settings-outline' },
  'share-2': { glyph: 'share-social-outline' },
  'shield-check': { glyph: 'shield-checkmark-outline' },
  sparkle: { glyph: 'sparkles-outline' },
  star: { glyph: 'star' },
  'star-half': { glyph: 'star-half' },
  'star-outline': { glyph: 'star-outline' },
  trash: { glyph: 'trash-outline' },
  trophy: { glyph: 'trophy-outline' },
  type: { glyph: 'text-outline' },
  'user-plus': { glyph: 'person-add-outline' },
  'user-round': { glyph: 'person-outline' },
  utensils: { glyph: 'restaurant-outline' },
  users: { glyph: 'people-outline' },
  x: { glyph: 'close' },
} satisfies Record<string, { glyph: IoniconName; rotate?: string }>;

export type IconName = keyof typeof Icons;

type IconProps = {
  name: IconName;
  size?: number;
  color?: keyof typeof Palette;
};

export function Icon({ name, size = 18, color = 'black' }: IconProps) {
  const icon: { glyph: IoniconName; rotate?: string } = Icons[name];
  return (
    <Ionicons
      name={icon.glyph}
      size={size}
      color={Palette[color]}
      accessible={false}
      style={icon.rotate ? { transform: [{ rotate: icon.rotate }] } : undefined}
    />
  );
}

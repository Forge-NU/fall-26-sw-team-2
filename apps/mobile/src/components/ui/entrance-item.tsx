import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';

import type { ListEntrance } from '@/hooks/use-list-entrance';

type EntranceItemProps = {
  entrance: ListEntrance;
  index: number;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
};

/** A list row that plays its list's first-open entrance (useListEntrance) */
export function EntranceItem({ entrance, index, style, children }: EntranceItemProps) {
  return (
    <Animated.View key={entrance.key} entering={entrance.entering(index)} style={style}>
      {children}
    </Animated.View>
  );
}

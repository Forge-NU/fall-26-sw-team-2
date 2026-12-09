import { StyleSheet, View } from 'react-native';
import type { UserSummary } from 'shared-types';

import { Avatar } from '@/components/ui/avatar';
import { Radii, Theme } from '@/constants/theme';
import { TripPageTokens } from '@/constants/trip-page-tokens';
import { displayName } from '@/lib/display-name';
import { memberAvatars } from '@/lib/invites';

const T = TripPageTokens.byline;

type AvatarStackProps = {
  /** In order: the first face is on the left */
  people: readonly Pick<UserSummary, 'id' | 'firstName' | 'lastName' | 'username' | 'avatarUrl'>[];
  /** The most faces to show */
  max?: number;
};

/**
 * Overlapping faces, like the trip page's people line and a Planning row
 * (SHARE-07, SHARE-10). Decoration only: the row around it says who's there.
 */
export function AvatarStack({ people, max = T.maxFaces }: AvatarStackProps) {
  const { shown } = memberAvatars([...people], max);
  return (
    <View style={styles.faces} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {shown.map((person, i) => (
        <View key={person.id} style={[styles.face, i > 0 && styles.overlap]}>
          {/* Avatar stack (58:3): 28 across, the 2 point ring included */}
          <Avatar name={displayName(person)} uri={person.avatarUrl} size="adder" />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  faces: { flexDirection: 'row', alignItems: 'center' },
  // A ring in the page color separates the overlapping faces
  face: { borderRadius: Radii.full, borderWidth: T.faceRing, borderColor: Theme.colors.background },
  overlap: { marginLeft: T.faceOverlap },
});

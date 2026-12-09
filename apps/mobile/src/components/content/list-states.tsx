import type { ComponentProps } from "react";
import { ActivityIndicator, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Animated from "react-native-reanimated";
import { AppText } from "@/components/ui/app-text";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadError } from "@/components/ui/load-error";
import { Skeleton } from "@/components/ui/skeleton";
import { SkeletonTokens } from "@/constants/skeleton-tokens";
import { Palette, Radii, Spacing } from "@/constants/theme";
import type { useInfiniteList } from "@/hooks/use-infinite-list";
import { useMotion } from "@/hooks/use-motion";

// The same states as #84's profile lists, so the two can share this once it merges

type List = Pick<
  ReturnType<typeof useInfiniteList<unknown>>,
  | "isPending"
  | "isError"
  | "error"
  | "refetch"
  | "isFetchingNextPage"
  | "isFetchNextPageError"
  | "fetchNextPage"
>;

type ListEmptyProps = {
  /** Leave off for lists that don't load, like places saved on the device */
  list?: List;
  title: string;
  description?: string;
  icon?: ComponentProps<typeof EmptyState>["icon"];
  /** Card skeletons (an image block and two lines) rather than user rows */
  cards?: boolean;
  /** The empty and error states with the icon on a coral circle (SAVED-04) */
  badge?: boolean;
  /** Finishes the error's "Couldn't load …", e.g. "your saved posts" */
  errorWhat?: string;
  /** Goes on the empty and error states (not the skeletons), e.g. to trim the badge's padding in a sheet */
  style?: StyleProp<ViewStyle>;
};

/** What a list shows with no rows: skeletons, the first-load error, or empty. */
export function ListEmpty({ list, title, description, icon, cards, badge, errorWhat, style }: ListEmptyProps) {
  const variant = badge ? "badge" : "plain";
  const motion = useMotion();
  if (list?.isPending) {
    return (
      <View style={cards ? styles.cardSkeletons : styles.skeletons}>
        {[0, 1, 2].map((i) =>
          cards ? (
            <CardSkeleton key={i} />
          ) : (
            <View key={i} style={styles.skeletonRow}>
              <Skeleton circle width={Spacing.five + Spacing.two} height={Spacing.five + Spacing.two} />
              <Skeleton width="60%" />
            </View>
          ),
        )}
      </View>
    );
  }
  // The error and empty states fade in over where the skeletons were, rather
  // than swapping in hard. Rows that load fade in through the list entrance.
  if (list?.isError) {
    return (
      <Animated.View entering={motion.fadeIn()}>
        <LoadError
          what={errorWhat}
          variant={variant}
          onRetry={() => void list.refetch()}
          style={[badge ? styles.badge : styles.centered, style]}
        />
      </Animated.View>
    );
  }
  return (
    <Animated.View entering={list ? motion.fadeIn() : undefined}>
      <EmptyState
        icon={icon}
        title={title}
        description={description}
        variant={variant}
        style={[badge ? styles.badge : styles.centered, style]}
      />
    </Animated.View>
  );
}

/** The kit's Card skeleton: an image block, then a wide and a narrow line */
function CardSkeleton() {
  const T = SkeletonTokens.card;
  return (
    <View style={styles.card}>
      <Skeleton height={T.imageHeight} style={styles.cardImage} />
      <Skeleton width={T.lineWide} height={T.lineWideHeight} style={styles.line} />
      <Skeleton width={T.lineNarrow} height={T.lineNarrowHeight} style={styles.line} />
    </View>
  );
}

/** Spinner while the next page loads, or a retry after it fails. */
export function ListFooter({ list }: { list: List }) {
  if (list.isFetchingNextPage) {
    return <ActivityIndicator color={Palette.neutral500} style={styles.footer} />;
  }
  if (list.isFetchNextPageError) {
    return (
      <View style={styles.footer}>
        <AppText variant="footnote" color="textSecondary">
          {"Couldn't load more"}
        </AppText>
        <Button title="Try again" variant="secondary" size="small" onPress={() => void list.fetchNextPage()} />
      </View>
    );
  }
  return null;
}

const styles = StyleSheet.create({
  skeletons: { gap: Spacing.three, paddingVertical: Spacing.three },
  cardSkeletons: { gap: Spacing.three },
  card: { gap: Spacing.twelve },
  cardImage: { borderRadius: Radii.lg },
  line: { borderRadius: Radii.full },
  skeletonRow: { flexDirection: "row", alignItems: "center", gap: Spacing.two },
  centered: { alignSelf: "center", marginTop: Spacing.five },
  // The badge state brings its own padding (SAVED-04: right under the tabs)
  badge: { alignSelf: "center" },
  footer: { alignItems: "center", gap: Spacing.two, paddingVertical: Spacing.three },
});

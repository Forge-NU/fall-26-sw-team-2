import { Pressable, StyleSheet, View } from "react-native";
import { IconButton } from "@/components/ui/icon-button";
import { AppText } from "@/components/ui/app-text";
import { Spacing } from "@/constants/theme";
import { Icon, type IconName } from "@/components/icon";
import { ContentTokens } from "@/constants/content-tokens";

// Outline icons that fill in when selected, like a liked heart or a saved bookmark
const selectedIcons: Partial<Record<IconName, IconName>> = {
  heart: "heart-filled",
  bookmark: "bookmark-filled",
};

export type Stat = {
  key: string;
  label: string;
  count: number;
  onPress?: () => void;
  icon?: IconName;
  selected?: boolean;
  /**
   * Makes the count its own button next to the icon, e.g. a like count that
   * opens who liked it while the heart still likes. At 0 the count isn't a target.
   */
  onCountPress?: () => void;
  /** The count button's label, e.g. "See who liked this" */
  countLabel?: string;
};
export function StatRow({ items }: { items: readonly Stat[] }) {
  return (
    <View style={styles.row}>
      {items.map((item) => {
        const label = `${item.count.toLocaleString()} ${item.label}`;
        if (item.onPress && item.icon && item.onCountPress) {
          return (
            <View key={item.key} style={styles.split}>
              <IconButton
                icon={item.icon}
                selectedIcon={selectedIcons[item.icon]}
                selected={item.selected}
                accessibilityLabel={label}
                onPress={item.onPress}
              />
              {item.count > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${item.countLabel ?? "See all"}, ${label}`}
                  onPress={item.onCountPress}
                  // No left slop: the count sits on top of the heart, so slop there would take its taps
                  hitSlop={{ top: Spacing.two, bottom: Spacing.two, right: Spacing.two, left: 0 }}
                  style={({ pressed }) => [styles.count, pressed && styles.pressed]}
                >
                  <AppText variant="label">{item.count.toLocaleString()}</AppText>
                </Pressable>
              ) : (
                // The heart's label already says "0 likes"
                <View
                  style={styles.count}
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                >
                  <AppText variant="label">0</AppText>
                </View>
              )}
            </View>
          );
        }
        if (item.onPress && item.icon) {
          return (
            <IconButton
              key={item.key}
              icon={item.icon}
              selectedIcon={selectedIcons[item.icon]}
              selected={item.selected}
              count={item.count}
              accessibilityLabel={label}
              onPress={item.onPress}
            />
          );
        }
        const content = (
          <>
            {item.icon && (
              <Icon
                name={
                  (item.selected && selectedIcons[item.icon]) || item.icon
                }
                size={Spacing.four}
                color={item.selected ? "coral" : "black"}
              />
            )}
            <AppText variant="label">{item.count.toLocaleString()}</AppText>
            {!item.icon && (
              <AppText variant="caption" color="placeholderGray">
                {item.label}
              </AppText>
            )}
          </>
        );
        return item.onPress ? (
          <Pressable
            key={item.key}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={
              item.selected === undefined
                ? undefined
                : { selected: item.selected }
            }
            onPress={item.onPress}
            style={[styles.stat, styles.action]}
          >
            {content}
          </Pressable>
        ) : (
          <View
            key={item.key}
            accessible
            accessibilityLabel={label}
            style={styles.stat}
          >
            {content}
          </View>
        );
      })}
    </View>
  );
}
const styles = StyleSheet.create({
  action: { minHeight: ContentTokens.actionSize },
  split: { flexDirection: "row", alignItems: "center" },
  // The heart's button already pads its icon, so the count sits close to it
  count: {
    minHeight: ContentTokens.actionSize,
    justifyContent: "center",
    marginLeft: -Spacing.one,
    paddingRight: Spacing.one,
  },
  pressed: { opacity: ContentTokens.pressedOpacity },
  // One line: wrapping inside a card's half-width side stacked likes over
  // comments on some saved posts (SAVED-02)
  row: { flexDirection: "row", gap: Spacing.three },
  stat: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.one,
    paddingVertical: Spacing.two,
  },
});

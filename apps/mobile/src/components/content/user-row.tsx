import { Pressable, StyleSheet, View } from "react-native";
import type { UserSummary } from "shared-types";
import { AppText } from "@/components/ui/app-text";
import { Avatar } from "@/components/ui/avatar";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Spacing, Theme } from "@/constants/theme";
import { Icon, type IconName } from "@/components/icon";
import { ButtonTokens } from "@/constants/button-tokens";
import { displayName } from "@/lib/display-name";

export type UserRowProps = {
  user: UserSummary;
  subtitle?: string;
  subtitleIcon?: IconName;
  verified?: boolean;
  /** Gray Footnote text on the right instead of a button, like "Owner" (SHARE-05a) */
  trailingLabel?: string;
  /** A glyph before the trailing label: the check on "Invited" (SHARE-03) */
  trailingIcon?: IconName;
  /** The User row's own 8 above and below (26:266), for lists with 4 between rows */
  padded?: boolean;
  /** A list row (POST-06): padded, and the border/divider hairline under it */
  divided?: boolean;
  onPress?: () => void;
  /** A small button on the right. tinted (the default) for Follow, primary for Invite (SHARE-03), secondary for Following or Remove. */
  action?: Pick<ButtonProps, "title" | "onPress" | "loading" | "disabled"> & {
    variant?: "primary" | "tinted" | "secondary";
  };
};

export function UserRow({
  user,
  subtitle,
  subtitleIcon,
  verified,
  padded = false,
  divided = false,
  trailingLabel,
  trailingIcon,
  onPress,
  action,
}: UserRowProps) {
  const name = displayName(user);
  const identity = (
    <>
      <Avatar name={name} uri={user.avatarUrl} size="row" />
      <View style={styles.copy}>
        <View style={styles.name}>
          <AppText
            variant="headline"
            numberOfLines={1}
            style={styles.subtitleText}
          >
            {name}
          </AppText>
          {verified && <Icon name="badge-check" size={Spacing.three} />}
        </View>
        <View style={styles.subtitle}>
          {subtitleIcon && (
            <Icon
              name={subtitleIcon}
              size={SUBTITLE_ICON}
              color="neutral500"
            />
          )}
          {/* User row (26:266): @handle in Subhead. Post author (77:188): the
              date in Footnote, after a 14 point icon */}
          <AppText
            variant={subtitleIcon ? "footnote" : "subhead"}
            color="textSecondary"
            numberOfLines={2}
            style={styles.subtitleText}
          >
            {subtitle ?? `@${user.username}`}
          </AppText>
        </View>
      </View>
    </>
  );
  return (
    <View style={[styles.row, (padded || divided) && styles.padded, divided && styles.divided]}>
      {onPress ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`View ${name}'s profile`}
          onPress={onPress}
          style={styles.identity}
        >
          {identity}
        </Pressable>
      ) : (
        <View style={styles.identity}>{identity}</View>
      )}
      {trailingLabel && !action ? (
        <View style={styles.trailing}>
          {trailingIcon ? <Icon name={trailingIcon} size={SUBTITLE_ICON} color="neutral500" /> : null}
          <AppText variant="footnote" color="textSecondary">
            {trailingLabel}
          </AppText>
        </View>
      ) : null}
      {action && (
        <View style={styles.actionArea}>
          <Button
            {...action}
            variant={action.variant ?? "tinted"}
            size="small"
            style={styles.action}
          />
        </View>
      )}
    </View>
  );
}

const SUBTITLE_ICON = 14;

const styles = StyleSheet.create({
  name: { flexDirection: "row", alignItems: "center", gap: Spacing.one },
  row: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: Spacing.two,
  },
  padded: { paddingVertical: Spacing.two },
  trailing: { flexDirection: "row", alignItems: "center", gap: Spacing.one },
  divided: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.colors.border,
  },
  identity: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.twelve,
    flex: 1,
    minWidth: 0,
  },
  copy: { flex: 1, minWidth: 0, gap: Spacing.half },
  subtitle: { flexDirection: "row", alignItems: "center", gap: Spacing.one },
  subtitleText: { flexShrink: 1 },
  action: { minWidth: 0, flexShrink: 1 },
  actionArea: {
    minHeight: ButtonTokens.minHeight,
    justifyContent: "center",
    flexShrink: 1,
  },
});

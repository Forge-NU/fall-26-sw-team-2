import { IconButton } from "@/components/ui/icon-button";
import { Spacing } from "@/constants/theme";

export function ShareAction({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}) {
  return (
    <IconButton
      icon="share"
      iconSize={Spacing.four}
      accessibilityLabel={label}
      onPress={onPress}
    />
  );
}

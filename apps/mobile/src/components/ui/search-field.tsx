import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { IconButton } from '@/components/ui/icon-button';
import { Input, type InputProps } from '@/components/ui/input';
import { InputTokens } from '@/constants/input-tokens';
import { Spacing, Theme } from '@/constants/theme';
import { IconSizes } from '@/constants/icon-tokens';

export type SearchFieldProps = Omit<InputProps, 'variant' | 'label' | 'error' | 'hint'> & {
  value: string;
  onChangeText: (text: string) => void;
};

/**
 * The gray search field from the frames (TRIP-01a): a magnifier, the kit's
 * bare Input, and a clear button once there's text.
 */
export function SearchField({ value, onChangeText, style, ...props }: SearchFieldProps) {
  return (
    <View style={styles.field}>
      <Icon name="search" size={IconSizes.accessory} color="placeholderGray" />
      <Input
        {...props}
        variant="bare"
        value={value}
        onChangeText={onChangeText}
        returnKeyType="search"
        autoCorrect={false}
        containerStyle={styles.input}
        style={style}
      />
      {value ? (
        <IconButton icon="x" iconSize={IconSizes.inline} accessibilityLabel="Clear search" onPress={() => onChangeText('')} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    minHeight: InputTokens.minHeight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingLeft: InputTokens.paddingHorizontal,
    paddingRight: Spacing.one,
    borderRadius: InputTokens.borderRadius,
    backgroundColor: Theme.colors.backgroundElement,
  },
  input: { flex: 1, width: undefined },
});

import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { TextInput, View, type TextInputProps } from 'react-native';

import { Tappable } from './Tappable';
import { Text } from './Text';
import { colors } from './tokens';

type InputProps = Pick<
  TextInputProps,
  'keyboardType' | 'maxLength' | 'autoComplete' | 'autoFocus' | 'autoCapitalize' | 'returnKeyType' | 'onSubmitEditing' | 'textContentType'
>;

type Common = {
  /** Shown above the field, and read as its name. In the search variant it is only read, never shown. */
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  testID: string;
  /** Shown under the field in the danger colour; also turns the border red. */
  error?: string;
  placeholder?: string;
  /** Told when the field gains or loses focus (a search screen that changes while the field is in use). */
  onFocusChange?: (focused: boolean) => void;
  /** The field gained or lost the cursor (e.g. to scroll it clear of the keyboard). */
  onFocus?: () => void;
  onBlur?: () => void;
} & InputProps;

export type TextFieldProps =
  | (Common & { variant?: 'field' })
  | (Common & {
      /** A search box: magnifier, no visible label, and a clear button while there is text. */
      variant: 'search';
      /** Accessibility label of the clear button (translated by the caller). */
      clearLabel: string;
    });

/** The border says the state: red with an error, pink while typing, otherwise a boundary that passes 3:1. */
const borderFor = (error: string | undefined, focused: boolean) =>
  error ? 'border-danger' : focused ? 'border-primary' : 'border-border-strong';

export function TextField(props: TextFieldProps) {
  const { label, error, testID, variant, value, onChangeText, onFocusChange, onFocus, onBlur, ...rest } = props;
  const [focused, setFocused] = useState(false);
  const focus = {
    onFocus: () => {
      setFocused(true);
      onFocusChange?.(true);
      onFocus?.();
    },
    onBlur: () => {
      setFocused(false);
      onFocusChange?.(false);
      onBlur?.();
    },
  };
  const border = borderFor(error, focused);
  const message = error ? (
    <Text variant="error" testID={`${testID}-error`} accessibilityLiveRegion="polite">
      {error}
    </Text>
  ) : null;

  if (variant === 'search') {
    const { clearLabel, ...input } = rest as typeof rest & { clearLabel: string };
    return (
      <View className="gap-1">
        <View className={`min-h-12 flex-row items-center gap-2 rounded-lg border bg-card ps-3 ${border}`}>
          <Ionicons name="search" size={20} color={colors.muted} accessibilityElementsHidden importantForAccessibility="no" />
          <TextInput
            testID={testID}
            accessibilityLabel={label}
            accessibilityHint={error}
            placeholderTextColor={colors.muted}
            autoCorrect={false}
            returnKeyType="search"
            value={value}
            onChangeText={onChangeText}
            className="flex-1 py-3 text-base text-text"
            {...focus}
            {...input}
          />
          {value ? (
            <Tappable
              testID={`${testID}-clear`}
              accessibilityRole="button"
              accessibilityLabel={clearLabel}
              onPress={() => onChangeText('')}
              className="h-11 w-11 items-center justify-center"
            >
              <Ionicons name="close-circle" size={20} color={colors.muted} />
            </Tappable>
          ) : (
            <View className="w-3" />
          )}
        </View>
        {message}
      </View>
    );
  }

  return (
    <View className="gap-1">
      <Text variant="muted">{label}</Text>
      <TextInput
        testID={testID}
        accessibilityLabel={label}
        accessibilityHint={error}
        placeholderTextColor={colors.muted}
        autoCorrect={false}
        value={value}
        onChangeText={onChangeText}
        className={`rounded-lg border bg-card px-3 py-3 text-base text-text ${border}`}
        {...focus}
        {...rest}
      />
      {message}
    </View>
  );
}

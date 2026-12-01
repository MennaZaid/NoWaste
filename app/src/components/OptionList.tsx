// A vertical list of options: "single" is a radio group (account type), "multiple" is a checklist (accepted food
// types). Each row is a full-width touch target, and screen readers hear the role and whether it is chosen (NFR-07a).
// Rows follow the layout direction, so in Arabic the mark sits on the right.
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';
import { colors, minTouchSize, radius, spacing } from '@/theme';

export interface ListOption<T extends string> {
  value: T;
  label: string;
  description?: string;
  /** Shown but cannot be chosen (for example landfill until US-25). */
  disabled?: boolean;
  /** D-134: a decorative icon in a soft tile at the start of the row, as in the mockups (role, food type). */
  icon?: IconName;
}

interface OptionListProps<T extends string> {
  options: readonly ListOption<T>[];
  selected: readonly T[];
  onToggle: (value: T) => void;
  multiple?: boolean;
  label: string;
  error?: string;
  testID?: string;
}

export function OptionList<T extends string>({
  options,
  selected,
  onToggle,
  multiple = false,
  label,
  error,
  testID,
}: OptionListProps<T>) {
  const invalid = error !== undefined;
  return (
    <View style={styles.container}>
      <AppText variant="label">{label}</AppText>
      <View
        testID={testID}
        accessibilityRole={multiple ? 'list' : 'radiogroup'}
        accessibilityLabel={label}
        style={[styles.list, invalid && styles.listInvalid]}
      >
        {options.map((option) => {
          const checked = selected.includes(option.value);
          const mark = (
            <View style={[multiple ? styles.box : styles.circle, checked && styles.markChecked]}>
              {checked ? (
                <AppText variant="caption" color="onPrimary" center style={styles.tick}>
                  {multiple ? '✓' : '●'}
                </AppText>
              ) : null}
            </View>
          );
          return (
            <Pressable
              key={option.value}
              disabled={option.disabled}
              onPress={() => {
                onToggle(option.value);
              }}
              accessibilityRole={multiple ? 'checkbox' : 'radio'}
              accessibilityLabel={option.label}
              accessibilityHint={option.description}
              accessibilityState={{ checked, disabled: option.disabled === true }}
              style={({ pressed }) => [
                styles.row,
                checked && styles.rowChecked,
                option.disabled === true && styles.rowDisabled,
                pressed && styles.pressed,
              ]}
            >
              {option.icon !== undefined ? (
                <View style={[styles.tile, checked && styles.tileChecked]}>
                  <Icon name={option.icon} size={22} color={checked ? 'onPrimary' : 'cta'} />
                </View>
              ) : null}
              {option.icon === undefined ? mark : null}
              <View style={styles.text}>
                <AppText variant="label">{option.label}</AppText>
                {option.description !== undefined ? (
                  <AppText variant="caption" color="textMuted">
                    {option.description}
                  </AppText>
                ) : null}
              </View>
              {/* With an icon, the mark sits at the end of the row, as in the mockups. */}
              {option.icon !== undefined ? mark : null}
            </Pressable>
          );
        })}
      </View>
      {invalid ? (
        <AppText variant="caption" color="error" accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.sm,
  },
  list: {
    gap: spacing.sm,
  },
  listInvalid: {
    borderStartWidth: 3,
    borderColor: colors.error,
    paddingStart: spacing.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: minTouchSize + 12,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  rowChecked: {
    borderColor: colors.primary,
    backgroundColor: colors.accent,
  },
  rowDisabled: {
    borderStyle: 'dashed',
    backgroundColor: colors.background,
  },
  pressed: {
    opacity: 0.75,
  },
  box: {
    width: 26,
    height: 26,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: colors.border,
    justifyContent: 'center',
  },
  circle: {
    width: 24,
    height: 24,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: colors.border,
    justifyContent: 'center',
  },
  markChecked: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  tick: {
    lineHeight: 18,
    fontWeight: '700',
  },
  text: {
    flex: 1,
    gap: 2,
  },
  tile: {
    width: 44,
    height: 44,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.ctaSoft,
  },
  tileChecked: {
    backgroundColor: colors.primary,
  },
});

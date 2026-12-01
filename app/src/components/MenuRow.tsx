// D-134: one row of the mockups' menus (Shop, Profile, Manage): an icon in a soft tile, the label, an optional value
// and a chevron that points the reading way. The whole row is one button.
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, minTouchSize, radius, spacing } from '@/theme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

export function MenuRow({
  icon,
  label,
  value,
  onPress,
  testID,
  accessibilityHint,
  danger = false,
}: {
  icon: IconName;
  label: string;
  value?: string;
  onPress: () => void;
  testID?: string;
  accessibilityHint?: string;
  danger?: boolean;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={value === undefined ? label : `${label}, ${value}`}
      accessibilityHint={accessibilityHint}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={styles.tile}>
        <Icon name={icon} size={20} color={danger ? 'error' : 'primary'} />
      </View>
      <AppText variant="body" color={danger ? 'error' : 'text'} style={styles.label}>
        {label}
      </AppText>
      {value !== undefined ? (
        <AppText variant="caption" color="textMuted">
          {value}
        </AppText>
      ) : null}
      {danger ? null : <Icon name="chevron" size={18} color="textMuted" />}
    </Pressable>
  );
}

/** A white rounded card that holds menu rows, with a small title above it. */
export function MenuGroup({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <View style={styles.group}>
      {title !== undefined ? (
        <AppText variant="caption" color="textMuted" style={styles.groupTitle}>
          {title}
        </AppText>
      ) : null}
      <View style={styles.card}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: minTouchSize + 8,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  pressed: {
    backgroundColor: colors.accent,
  },
  tile: {
    width: 38,
    height: 38,
    borderRadius: radius.sm,
    backgroundColor: colors.ctaSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    flex: 1,
  },
  group: {
    gap: spacing.xs,
  },
  groupTitle: {
    paddingHorizontal: spacing.xs,
  },
  card: {
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
});

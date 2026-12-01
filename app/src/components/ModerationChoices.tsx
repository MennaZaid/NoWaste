// D-133 (US-08, US-42, US-49): the administrator's choices on an account, a flag or a report. Pressing a choice opens a
// confirm step that says what will happen (IF-UI: confirm before actions that cannot be undone), with an optional
// note to the account owner (at most MODERATION_NOTE_MAX characters, the shared rule the server also applies);
// Confirm sends it, Back closes the step.
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { MODERATION_NOTE_MAX, validateModerationNote } from '@nowaste/shared';
import { localDigits } from '@/i18n/digits';
import { useLanguage } from '@/i18n/LanguageProvider';
import { colors, radius, spacing } from '@/theme';
import { AppText } from './AppText';
import { Button } from './Button';
import { TextField } from './TextField';

export interface ModerationChoice<K extends string> {
  key: K;
  label: string;
  /** What will happen, shown before Confirm. */
  confirm: string;
  /** Whether the administrator may write a note to the owner. */
  withNote: boolean;
  /** Shown as the main (filled) button. */
  primary?: boolean;
}

export function ModerationChoices<K extends string>({
  testID,
  choices,
  busy,
  onDecide,
}: {
  testID: string;
  choices: ModerationChoice<K>[];
  busy: boolean;
  onDecide: (key: K, note: string | undefined) => void;
}) {
  const { t } = useTranslation();
  const { language } = useLanguage();
  const [chosen, setChosen] = useState<ModerationChoice<K> | null>(null);
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState(false);

  if (chosen === null) {
    return (
      <View testID={testID} style={styles.stack}>
        {choices.map((choice) => (
          <View key={choice.key}>
            <Button
              testID={`${testID}-${choice.key}`}
              variant={choice.primary === true ? 'primary' : 'secondary'}
              label={choice.label}
              disabled={busy}
              onPress={() => {
                setChosen(choice);
                setNote('');
                setNoteError(false);
              }}
            />
          </View>
        ))}
      </View>
    );
  }

  const length = [...note.trim()].length;
  return (
    <View testID={`${testID}-confirm`} style={styles.panel}>
      <AppText>{chosen.confirm}</AppText>
      {chosen.withNote ? (
        <TextField
          testID={`${testID}-note`}
          label={t('moderation.noteLabel')}
          placeholder={t('moderation.notePlaceholder')}
          value={note}
          onChangeText={(text) => {
            setNote(text);
            setNoteError(false);
          }}
          error={noteError ? t('moderation.noteTooLong', { max: MODERATION_NOTE_MAX }) : undefined}
          multiline
          below={
            <AppText variant="caption" color={length > MODERATION_NOTE_MAX ? 'error' : 'textMuted'}>
              {t('report.reasonCount', {
                count: localDigits(length, language),
                max: localDigits(MODERATION_NOTE_MAX, language),
              })}
            </AppText>
          }
        />
      ) : null}
      <View style={styles.choices}>
        <View style={styles.choice}>
          <Button
            testID={`${testID}-back`}
            variant="secondary"
            label={t('moderation.back')}
            disabled={busy}
            onPress={() => {
              setChosen(null);
            }}
          />
        </View>
        <View style={styles.choice}>
          <Button
            testID={`${testID}-yes`}
            label={t('moderation.confirm')}
            busy={busy}
            onPress={() => {
              const check = validateModerationNote(note);
              if (!check.ok) {
                setNoteError(true);
                return;
              }
              onDecide(chosen.key, check.value ?? undefined);
            }}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Each choice on its own full-width row, so a longer label ("Suspend vendor") is never cut off on a narrow phone.
  stack: {
    gap: spacing.sm,
  },
  choices: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  choice: {
    flexGrow: 1,
    minWidth: 140,
  },
  panel: {
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.accent,
  },
});

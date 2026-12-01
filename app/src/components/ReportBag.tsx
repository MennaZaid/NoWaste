// US-48 (FR-TGI-09, E-TGI-04, D-133): on a Completed reservation the customer can report a bad bag, once: what was
// wrong ("Spoiled" or "Not as described"), a required short reason (the shared rules the server also applies) and an
// optional photo. The report goes to the NoWaste team (not the shop); the server allows it only for the hours set in
// its settings after the handover and says how many when it is too late. Afterwards the reservation shows that the
// report is being reviewed, or was reviewed.
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import {
  BAD_BAG_KINDS,
  PHOTO_MAX_BYTES,
  TEXT_LIMITS,
  validateBadBagReport,
  type BadBagKind,
} from '@nowaste/shared';
import { reportBadBag, uploadReportPhoto, type Reservation } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import { localDigits } from '@/i18n/digits';
import { compressPhoto } from '@/listings/compressPhoto';
import { useLanguage } from '@/i18n/LanguageProvider';
import { colors, radius, spacing, cardShadow } from '@/theme';
import { AppText } from './AppText';
import { Button } from './Button';
import { Notice } from './Notice';
import { OptionList } from './OptionList';
import { PhotoPicker } from './PhotoPicker';
import { TextField } from './TextField';

const KIND_KEY: Record<BadBagKind, string> = { Spoiled: 'spoiled', 'Not as described': 'notAsDescribed' };

type Problem =
  | { key: 'kind' | 'reason' | 'failed' | 'alreadyReported' | 'photoFailed' | 'photoTooLarge' }
  | { key: 'tooLate'; hours: number };

export function ReportBag({
  reservation,
  onReported,
}: {
  reservation: Reservation;
  onReported: (reservation: Reservation) => void;
}) {
  const { t } = useTranslation();
  const { language } = useLanguage();
  const { token, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<BadBagKind | null>(null);
  const [reason, setReason] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);
  const [justSent, setJustSent] = useState(false);

  if (reservation.status !== 'Completed') return null;

  const given = reservation.report ?? null;
  if (given !== null) {
    return (
      <View testID="report-given" style={styles.box}>
        {justSent ? <Notice testID="report-sent" tone="info" message={t('report.sent')} /> : null}
        <AppText color="textMuted">
          {t(given.status === 'Open' ? 'report.statusOpen' : 'report.statusDone')}
        </AppText>
      </View>
    );
  }

  if (!open) {
    return (
      <Button
        testID="report-open"
        variant="secondary"
        label={t('report.open')}
        onPress={() => {
          setOpen(true);
        }}
      />
    );
  }

  const max = TEXT_LIMITS.description;
  const length = [...reason.trim()].length;

  async function send() {
    if (token === null) return;
    const check = validateBadBagReport({ kind, reason });
    if (!check.ok) {
      setProblem({ key: check.fields.includes('kind') ? 'kind' : 'reason' });
      return;
    }
    setBusy(true);
    setProblem(null);
    let photoKey: string | undefined;
    if (photo !== null) {
      // NFR-08a: like listing photos, the photo is made small enough (PHOTO_MAX_BYTES) before it is sent.
      let small: string | null;
      try {
        small = await compressPhoto(photo, PHOTO_MAX_BYTES);
      } catch {
        // The phone could not process the photo: that is a failed photo, not a photo that is too large.
        setBusy(false);
        setProblem({ key: 'photoFailed' });
        return;
      }
      if (small === null) {
        setBusy(false);
        setProblem({ key: 'photoTooLarge' });
        return;
      }
      const uploaded = await uploadReportPhoto(token, small);
      if (uploaded.kind === 'ok') photoKey = uploaded.photoKey;
      else if (uploaded.kind === 'unauthorized' || uploaded.kind === 'suspended') {
        setBusy(false);
        void signOut();
        return;
      } else {
        setBusy(false);
        setProblem({ key: uploaded.kind === 'tooLarge' ? 'photoTooLarge' : 'photoFailed' });
        return;
      }
    }
    const result = await reportBadBag(token, reservation.id, {
      kind: check.value.kind,
      reason: check.value.reason,
      ...(photoKey === undefined ? {} : { photoKey }),
    });
    setBusy(false);
    if (result.kind === 'ok') {
      setJustSent(true);
      onReported({ ...reservation, report: { kind: check.value.kind, status: result.status } });
    } else if (result.kind === 'invalid') {
      setProblem({ key: result.fields.includes('kind') ? 'kind' : 'reason' });
    } else if (result.kind === 'tooLate') setProblem({ key: 'tooLate', hours: result.hours });
    else if (result.kind === 'alreadyReported') setProblem({ key: 'alreadyReported' });
    else if (result.kind === 'unauthorized' || result.kind === 'suspended') void signOut();
    else setProblem({ key: 'failed' });
  }

  const notice =
    problem === null || problem.key === 'kind' || problem.key === 'reason'
      ? null
      : problem.key === 'tooLate'
        ? t('report.tooLate', { hours: localDigits(problem.hours, language) })
        : t(`report.${problem.key}`);

  return (
    <View testID="report-form" style={styles.box}>
      <AppText variant="heading" accessibilityRole="header">
        {t('report.title')}
      </AppText>
      <AppText color="textMuted">{t('report.hint')}</AppText>
      <OptionList<BadBagKind>
        testID="report-kind"
        label={t('report.kindLabel')}
        options={BAD_BAG_KINDS.map((value) => ({ value, label: t(`report.kinds.${KIND_KEY[value]}`) }))}
        selected={kind === null ? [] : [kind]}
        onToggle={(value) => {
          setKind(value);
          if (problem?.key === 'kind') setProblem(null);
        }}
      />
      {problem?.key === 'kind' ? (
        <AppText testID="report-kind-error" color="error">
          {t('report.chooseKind')}
        </AppText>
      ) : null}
      <TextField
        testID="report-reason"
        label={t('report.reasonLabel')}
        placeholder={t('report.reasonPlaceholder')}
        value={reason}
        onChangeText={(text) => {
          setReason(text);
          if (problem?.key === 'reason') setProblem(null);
        }}
        error={problem?.key === 'reason' ? t('report.reasonNeeded', { max }) : undefined}
        multiline
        below={
          <AppText variant="caption" color={length > max ? 'error' : 'textMuted'}>
            {t('report.reasonCount', {
              count: localDigits(length, language),
              max: localDigits(max, language),
            })}
          </AppText>
        }
      />
      <AppText variant="label">{t('report.photoLabel')}</AppText>
      <PhotoPicker uri={photo} onPick={setPhoto} />
      {notice !== null ? <Notice testID="report-problem" tone="error" message={notice} /> : null}
      <View style={styles.buttons}>
        <View style={styles.button}>
          <Button
            testID="report-back"
            variant="secondary"
            label={t('report.back')}
            disabled={busy}
            onPress={() => {
              setOpen(false);
            }}
          />
        </View>
        <View style={styles.button}>
          <Button
            testID="report-send"
            label={t('report.send')}
            busy={busy}
            onPress={() => {
              void send();
            }}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    ...cardShadow,
  },
  buttons: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  button: {
    flex: 1,
  },
});

// The AI assistant (US-36 FR-AST-01, US-37 FR-AST-02, decision D-124), for consumers. The consumer types a request in
// Arabic or English, or taps an example; the server says what it found or answers, as data, and this screen words it
// from the i18n texts (the AI never writes what the consumer reads, NFR-05). Results are the same offer rows as the
// map; "Searching for" shows what was understood. A question about "the second one" uses the offers shown last
// (kept here only); when several could be meant, the consumer taps one (E-AST-01). Read aloud (a switch, saved on the
// phone) speaks only the short summary with the phone's own voice (expo-speech); no audio is recorded or sent. If the
// assistant is unavailable, the map still works (E-AST-02). The location is sent with each request only (NFR-11a).
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Speech from 'expo-speech';
import { Redirect, router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { validateAssistantText } from '@nowaste/shared';
import { askAssistant, type AssistantReply, type Offer } from '@/api/client';
import { READ_ALOUD_KEY, summaryOf, understood } from '@/assistant/replyText';
import { useAuth } from '@/auth/AuthProvider';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import type { Coordinates } from '@/components/MapView';
import { Notice } from '@/components/Notice';
import { OfferRow } from '@/components/OfferRow';
import { Screen } from '@/components/Screen';
import { TextField } from '@/components/TextField';
import { useLanguage } from '@/i18n/LanguageProvider';
import { FALLBACK_CENTER, readDevicePosition } from '@/location/devicePosition';
import { colors, minTouchSize, radius, spacing } from '@/theme';

/** The longest typed message the app lets through; the server checks it again against the settings row ASSISTANT. */
const MAX_TEXT = 200;

const STARTERS = ['nearMe', 'cheap', 'byEight', 'myCode'] as const;

type Problem = 'unavailable' | 'unreachable' | 'unexpected';

type Said =
  | { from: 'me'; text: string }
  | { from: 'assistant'; reply: AssistantReply; question: string }
  | { from: 'assistant'; problem: Problem };

type Entry = Said & { id: number };

export default function AssistantScreen() {
  const { t } = useTranslation();
  const { direction, language } = useLanguage();
  const { token, signOut } = useAuth();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [text, setText] = useState('');
  const [textError, setTextError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [readAloud, setReadAloud] = useState(false);
  const [located, setLocated] = useState(true);
  // The position read when the screen opens; a message sent before it is known waits for it.
  const position = useRef<Promise<Coordinates | null> | null>(null);
  // The offers shown last, so "the second one" can be found; kept on the phone only.
  const recent = useRef<string[]>([]);
  const nextId = useRef(0);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);

  useEffect(() => {
    let active = true;
    position.current = readDevicePosition();
    void position.current.then((here) => {
      if (active) setLocated(here !== null);
    });
    AsyncStorage.getItem(READ_ALOUD_KEY)
      .then((saved) => {
        if (active) setReadAloud(saved === 'on');
      })
      .catch(() => undefined);
    return () => {
      active = false;
      void Speech.stop();
    };
  }, []);

  if (token === null) return <Redirect href="/" />;
  const session = token;

  function add(said: Said) {
    const id = nextId.current++;
    setEntries((list) => [...list, { ...said, id }]);
  }

  function speak(line: string) {
    void Speech.stop();
    Speech.speak(line, { language: language === 'ar' ? 'ar-EG' : 'en-US' });
  }

  function changeReadAloud(on: boolean) {
    setReadAloud(on);
    if (!on) void Speech.stop();
    AsyncStorage.setItem(READ_ALOUD_KEY, on ? 'on' : 'off').catch(() => undefined);
  }

  /** Sends a request; `only` asks about one chosen offer (E-AST-01) instead of the offers shown last. */
  async function send(words: string, only?: string) {
    const check = validateAssistantText(words, MAX_TEXT);
    if (!check.ok) {
      setTextError(true);
      return;
    }
    setTextError(false);
    if (only === undefined) add({ from: 'me', text: check.value });
    setText('');
    setBusy(true);
    const here = (await (position.current ?? Promise.resolve(null))) ?? FALLBACK_CENTER;
    const result = await askAssistant(session, {
      text: check.value,
      latitude: here.latitude,
      longitude: here.longitude,
      recentOfferIds: only === undefined ? recent.current : [only],
    });
    setBusy(false);
    if (result.kind === 'unauthorized' || result.kind === 'suspended') {
      await signOut();
      return;
    }
    if (result.kind === 'ok') {
      const reply = result.reply;
      if (reply.kind === 'results') recent.current = reply.offers.map((offer) => offer.id);
      add({ from: 'assistant', reply, question: check.value });
      if (readAloud) speak(summaryOf(reply, language, t));
      return;
    }
    if (result.kind === 'invalid') {
      setTextError(true);
      return;
    }
    const problem: Problem =
      result.kind === 'unavailable'
        ? 'unavailable'
        : result.kind === 'unreachable'
          ? 'unreachable'
          : 'unexpected';
    add({ from: 'assistant', problem });
    if (readAloud) speak(problem === 'unavailable' ? t('assistant.unavailable') : t(`errors.${problem}`));
  }

  function rows(entry: Entry, offers: Offer[], choosing: { question: string } | null) {
    return offers.map((offer) => (
      <OfferRow
        key={offer.id}
        testID={`assistant-${String(entry.id)}-offer-${offer.id}`}
        token={session}
        offer={offer}
        accessibilityHint={choosing === null ? undefined : t('assistant.chooseHint')}
        onPress={() => {
          if (choosing === null) router.push({ pathname: '/offers/[id]', params: { id: offer.id } });
          else void send(choosing.question, offer.id);
        }}
      />
    ));
  }

  function renderEntry(entry: Entry) {
    if (entry.from === 'me') {
      return (
        <View key={entry.id} style={[styles.bubble, styles.mine]}>
          <AppText color="onPrimary">{entry.text}</AppText>
        </View>
      );
    }
    if ('problem' in entry) {
      return (
        <View key={entry.id} testID={`assistant-reply-${String(entry.id)}`} style={styles.reply}>
          {entry.problem === 'unavailable' ? (
            <Notice testID="assistant-unavailable" tone="error" message={t('assistant.unavailable')}>
              <Button
                variant="secondary"
                label={t('assistant.openMap')}
                onPress={() => {
                  router.replace('/home');
                }}
              />
            </Notice>
          ) : (
            <Notice tone="error" message={t(`errors.${entry.problem}`)} />
          )}
        </View>
      );
    }
    const { reply } = entry;
    return (
      <View key={entry.id} testID={`assistant-reply-${String(entry.id)}`} style={styles.reply}>
        <AppText>{summaryOf(reply, language, t)}</AppText>
        {reply.kind === 'results' ? (
          <>
            <AppText variant="caption" color="textMuted">
              {understood(reply, language, t)}
            </AppText>
            {rows(entry, reply.offers, null)}
          </>
        ) : null}
        {reply.kind === 'choose' ? rows(entry, reply.offers, { question: entry.question }) : null}
      </View>
    );
  }

  return (
    <Screen>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View testID="assistant" style={[styles.fill, { direction }]}>
          <View style={styles.readAloud}>
            <AppText variant="label" style={styles.readAloudText}>
              {t('assistant.readAloud')}
            </AppText>
            <Switch
              testID="assistant-read-aloud"
              accessibilityLabel={t('assistant.readAloud')}
              value={readAloud}
              onValueChange={changeReadAloud}
              trackColor={{ true: colors.primary, false: colors.border }}
            />
          </View>
          <ScrollView
            ref={scroll}
            style={styles.fill}
            contentContainerStyle={styles.conversation}
            onContentSizeChange={() => {
              scroll.current?.scrollToEnd({ animated: true });
            }}
          >
            {!located ? <Notice tone="info" message={t('assistant.noLocation')} /> : null}
            {entries.length === 0 ? (
              <View style={styles.intro}>
                <AppText color="textMuted">{t('assistant.intro')}</AppText>
                <View style={styles.starters}>
                  {STARTERS.map((key) => (
                    <Pressable
                      key={key}
                      testID={`assistant-starter-${key}`}
                      accessibilityRole="button"
                      onPress={() => {
                        void send(t(`assistant.starters.${key}`));
                      }}
                      style={({ pressed }) => [styles.starter, pressed && styles.starterPressed]}
                    >
                      <AppText variant="label" color="primary">
                        {t(`assistant.starters.${key}`)}
                      </AppText>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}
            {entries.map(renderEntry)}
            {busy ? <ActivityIndicator testID="assistant-busy" color={colors.primary} /> : null}
          </ScrollView>
          <View style={styles.input}>
            <View style={styles.inputField}>
              <TextField
                testID="assistant-text"
                label={t('assistant.textLabel')}
                placeholder={t('assistant.placeholder')}
                value={text}
                onChangeText={(value) => {
                  setText(value);
                  setTextError(false);
                }}
                error={textError ? t('assistant.textError', { max: MAX_TEXT }) : undefined}
                maxLength={MAX_TEXT}
                returnKeyType="send"
                onSubmitEditing={() => {
                  void send(text);
                }}
              />
            </View>
            <Button
              testID="assistant-send"
              label={t('assistant.send')}
              busy={busy}
              busyLabel={t('assistant.sending')}
              onPress={() => {
                void send(text);
              }}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  readAloud: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    minHeight: minTouchSize,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  readAloudText: {
    flex: 1,
  },
  conversation: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  intro: {
    gap: spacing.md,
  },
  starters: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  starter: {
    minHeight: minTouchSize,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.surface,
  },
  starterPressed: {
    backgroundColor: colors.accent,
  },
  bubble: {
    maxWidth: '85%',
    padding: spacing.md,
    borderRadius: radius.lg,
  },
  mine: {
    alignSelf: 'flex-end',
    backgroundColor: colors.primary,
  },
  reply: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  input: {
    gap: spacing.sm,
    padding: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.background,
  },
  inputField: {
    gap: spacing.xs,
  },
});

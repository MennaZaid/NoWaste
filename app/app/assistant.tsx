// The AI assistant (US-36 FR-AST-01, US-37 FR-AST-02), for consumers, as a grounded chat (decision D-127). The
// consumer chats in Arabic or English, or taps an example; the server's language model answers in its own words using
// only NoWaste's data (its tools are the map search, an offer's live details and the consumer's reservations). The
// answer is labelled an AI answer with "check the details" (NFR-05a); the offers it is about are the same offer rows
// as the map, with the database's own values. The conversation is kept here only and sent with each message, with the
// offers shown so far, so "the cinnamon roll" or "number 2" can be found (NFR-11a: nothing is stored on the server).
// D-130 (Maryam, 2026-11-29): read aloud is removed; the text box stays above the keyboard (Android draws the app edge
// to edge, so the window no longer shrinks); "New chat" starts again; a failed message can be sent again with
// "Try again"; "Thinking…" shows while the answer comes. If the assistant is unavailable, the map still works (E-AST-02).
// D-131: when the AI service is only busy (its per-minute limit), the answer says so with the seconds to wait.
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Redirect, router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { validateAssistantText } from '@nowaste/shared';
import { chatWithAssistant, type ChatMessage, type ChatReply, type Offer } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import type { Coordinates } from '@/components/MapView';
import { Notice } from '@/components/Notice';
import { OfferRow } from '@/components/OfferRow';
import { Screen } from '@/components/Screen';
import { TextField } from '@/components/TextField';
import { useKeyboardOverlap } from '@/components/useKeyboardOverlap';
import { localDigits } from '@/i18n/digits';
import { useLanguage } from '@/i18n/LanguageProvider';
import { FALLBACK_CENTER, readDevicePosition } from '@/location/devicePosition';
import { colors, minTouchSize, radius, spacing } from '@/theme';

/** The longest typed message the app lets through; the server checks it again against the settings row ASSISTANT. */
const MAX_TEXT = 200;
/** The messages sent with each one; the server keeps only its settings length (ASSISTANT-CHAT). */
const HISTORY = 12;
/** The offers on the screen sent with each message, newest first. */
const SHOWN = 10;

const STARTERS = ['nearMe', 'cheap', 'byEight', 'myCode'] as const;

type Problem = 'unavailable' | 'busy' | 'unreachable' | 'unexpected';

type Said =
  | { from: 'me'; text: string }
  | { from: 'assistant'; reply: ChatReply }
  /** `words`: the message that failed, sent again by "Try again". */
  | { from: 'assistant'; problem: Problem; words: string; seconds?: number };

type Entry = Said & { id: number };

export default function AssistantScreen() {
  const { t } = useTranslation();
  const { direction, language } = useLanguage();
  const { token, signOut } = useAuth();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [text, setText] = useState('');
  const [textError, setTextError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [located, setLocated] = useState(true);
  // The position read when the screen opens; a message sent before it is known waits for it.
  const position = useRef<Promise<Coordinates | null> | null>(null);
  // The conversation as sent to the server, and the offers shown, newest first; kept on the phone only.
  const conversation = useRef<ChatMessage[]>([]);
  const shown = useRef<string[]>([]);
  const nextId = useRef(0);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  // D-130: the part of the screen under the keyboard; the text box is lifted by it.
  const area = useRef<ComponentRef<typeof View>>(null);
  const keyboard = useKeyboardOverlap(area);

  useEffect(() => {
    let active = true;
    position.current = readDevicePosition();
    void position.current.then((here) => {
      if (active) setLocated(here !== null);
    });
    return () => {
      active = false;
    };
  }, []);

  // When the keyboard opens, the newest message stays in sight.
  useEffect(() => {
    if (keyboard > 0) scroll.current?.scrollToEnd({ animated: true });
  }, [keyboard]);

  if (token === null) return <Redirect href="/" />;
  const session = token;

  function add(said: Said) {
    const id = nextId.current++;
    setEntries((list) => [...list, { ...said, id }]);
  }

  /** The words of an answer: the model's, or a fixed text when it gave none or they were not shown (NFR-05). */
  function wordsOf(reply: ChatReply): string {
    if (reply.kind === 'answer') return reply.text;
    return reply.kind === 'filtered' ? t('assistant.filtered') : t('assistant.notUnderstood');
  }

  /** D-130: forgets the conversation and the offers shown, as if the screen had just opened. */
  function newChat() {
    conversation.current = [];
    shown.current = [];
    setEntries([]);
    setText('');
    setTextError(false);
  }

  /** Sends a message; `retryOf` is the failed entry it replaces ("Try again"), so the message is not shown twice. */
  async function send(words: string, retryOf?: number) {
    if (busy) return;
    const check = validateAssistantText(words, MAX_TEXT);
    if (!check.ok) {
      setTextError(true);
      return;
    }
    setTextError(false);
    if (retryOf === undefined) {
      add({ from: 'me', text: check.value });
      setText('');
    } else {
      setEntries((list) => list.filter((entry) => entry.id !== retryOf));
    }
    setBusy(true);
    const messages: ChatMessage[] = [
      ...conversation.current,
      { role: 'user' as const, text: check.value },
    ].slice(-HISTORY);
    const here = (await (position.current ?? Promise.resolve(null))) ?? FALLBACK_CENTER;
    const result = await chatWithAssistant(session, {
      messages,
      latitude: here.latitude,
      longitude: here.longitude,
      shownOfferIds: shown.current,
    });
    setBusy(false);
    if (result.kind === 'unauthorized' || result.kind === 'suspended') {
      await signOut();
      return;
    }
    if (result.kind === 'ok') {
      const reply = result.reply;
      conversation.current = [...messages, { role: 'assistant' as const, text: wordsOf(reply) }].slice(
        -HISTORY,
      );
      const ids = reply.offers.map((offer) => offer.id);
      shown.current = [...ids, ...shown.current.filter((id) => !ids.includes(id))].slice(0, SHOWN);
      add({ from: 'assistant', reply });
      return;
    }
    if (result.kind === 'invalid') {
      setTextError(true);
      return;
    }
    if (result.kind === 'busy') {
      add({ from: 'assistant', problem: 'busy', words: check.value, seconds: result.retryAfterSeconds });
      return;
    }
    const problem: Problem =
      result.kind === 'unavailable'
        ? 'unavailable'
        : result.kind === 'unreachable'
          ? 'unreachable'
          : 'unexpected';
    add({ from: 'assistant', problem, words: check.value });
  }

  function rows(entry: Entry, offers: Offer[]) {
    return offers.map((offer) => (
      <OfferRow
        key={offer.id}
        testID={`assistant-${String(entry.id)}-offer-${offer.id}`}
        token={session}
        offer={offer}
        onPress={() => {
          router.push({ pathname: '/offers/[id]', params: { id: offer.id } });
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
      const tryAgain = (
        <Button
          testID={`assistant-try-again-${String(entry.id)}`}
          variant="secondary"
          label={t('assistant.tryAgain')}
          disabled={busy}
          onPress={() => {
            void send(entry.words, entry.id);
          }}
        />
      );
      return (
        <View key={entry.id} testID={`assistant-reply-${String(entry.id)}`} style={styles.reply}>
          {entry.problem === 'unavailable' ? (
            <Notice testID="assistant-unavailable" tone="error" message={t('assistant.unavailable')}>
              {tryAgain}
              <Button
                variant="secondary"
                label={t('assistant.openMap')}
                onPress={() => {
                  router.replace('/home');
                }}
              />
            </Notice>
          ) : entry.problem === 'busy' ? (
            <Notice
              testID="assistant-busy-notice"
              tone="info"
              message={t('assistant.busy', { seconds: localDigits(entry.seconds ?? 10, language) })}
            >
              {tryAgain}
            </Notice>
          ) : (
            <Notice tone="error" message={t(`errors.${entry.problem}`)}>
              {tryAgain}
            </Notice>
          )}
        </View>
      );
    }
    const { reply } = entry;
    return (
      <View key={entry.id} testID={`assistant-reply-${String(entry.id)}`} style={styles.reply}>
        {/* NFR-05a: the model's words are labelled an AI answer; the cards below carry the real values. */}
        {reply.kind === 'answer' ? (
          <AppText testID={`assistant-ai-label-${String(entry.id)}`} variant="caption" color="primary">
            {t('assistant.aiLabel')}
          </AppText>
        ) : null}
        <AppText>{wordsOf(reply)}</AppText>
        {rows(entry, reply.offers)}
        {reply.kind === 'answer' ? (
          <AppText variant="caption" color="textMuted">
            {t('assistant.checkDetails')}
          </AppText>
        ) : null}
      </View>
    );
  }

  return (
    <Screen>
      <View ref={area} testID="assistant" style={[styles.fill, { direction, paddingBottom: keyboard }]}>
        {entries.length > 0 ? (
          <View style={styles.bar}>
            <Pressable
              testID="assistant-new-chat"
              accessibilityRole="button"
              accessibilityHint={t('assistant.newChatHint')}
              disabled={busy}
              onPress={newChat}
              style={({ pressed }) => [styles.newChat, pressed && styles.starterPressed]}
            >
              <AppText variant="label" color="primary">
                {t('assistant.newChat')}
              </AppText>
            </Pressable>
          </View>
        ) : null}
        <ScrollView
          ref={scroll}
          style={styles.fill}
          contentContainerStyle={styles.conversation}
          keyboardShouldPersistTaps="handled"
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
          {busy ? (
            <View testID="assistant-busy" style={styles.thinking} accessibilityLiveRegion="polite">
              <ActivityIndicator color={colors.primary} />
              <AppText color="textMuted">{t('assistant.thinking')}</AppText>
            </View>
          ) : null}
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
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  bar: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  newChat: {
    minHeight: minTouchSize,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: 20,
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
  thinking: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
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

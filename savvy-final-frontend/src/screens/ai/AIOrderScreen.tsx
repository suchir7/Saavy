import React, { useRef, useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, TextInput,
  TouchableOpacity, Animated, Platform, KeyboardAvoidingView,
  Keyboard, ActivityIndicator, Dimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from '../../utils/haptics';
import Svg, { Path, Rect, Circle } from 'react-native-svg';
import { Colors, Typography, Spacing, Radius } from '../../constants/theme';
import { AnimatedPressable, StatusBadge } from '../../components/ui';
import { useSavvyStore } from '../../store';
import { ChatMessage, FoodResult } from '../../types';

const { width: W } = Dimensions.get('window');

// ── Icons ─────────────────────────────────────────────────────────
const MicIcon = () => (
  <Svg width={16} height={16} viewBox="0 0 16 16" fill="none">
    <Rect x="5" y="1" width="6" height="8" rx="3" stroke="white" strokeWidth={1.4}/>
    <Path d="M2 8c0 3.3 2.7 6 6 6s6-2.7 6-6M8 14v2" stroke="white" strokeWidth={1.4} strokeLinecap="round"/>
  </Svg>
);
const SendIcon = () => (
  <Svg width={16} height={16} viewBox="0 0 16 16" fill="none">
    <Path d="M14 8L2 2l2.5 6L2 14 14 8z" stroke="white" strokeWidth={1.5} strokeLinejoin="round" fill="none"/>
  </Svg>
);
const ClearIcon = () => (
  <Svg width={14} height={14} viewBox="0 0 14 14" fill="none">
    <Path d="M2 2l10 10M12 2L2 12" stroke="rgba(255,255,255,0.5)" strokeWidth={1.4} strokeLinecap="round"/>
  </Svg>
);

// ── Quick prompts ─────────────────────────────────────────────────
const QUICK_PROMPTS = [
  '🌶️ Spicy, ₹150',
  '🍛 Biryani under ₹200',
  '🥗 Healthy, veg',
  '🍕 Pizza night',
  '⚡ Under 20 min',
];

// ── Result Card ───────────────────────────────────────────────────
function ResultCard({ item, index, isDineout }: { item: FoodResult; index: number; isDineout: boolean }) {
  const anim = useRef(new Animated.Value(0)).current;
  const slideX = useRef(new Animated.Value(20)).current;
  const details = isDineout
    ? [item.locality, item.distanceKm != null ? `${item.distanceKm} km away` : null]
    : [item.cuisine, item.deliveryTime ? `${item.deliveryTime} min` : null, item.rating ? `⭐ ${item.rating}` : null];

  useEffect(() => {
    Animated.parallel([
      Animated.timing(anim,   { toValue: 1, duration: 350, delay: index * 80, useNativeDriver: true }),
      Animated.spring(slideX, { toValue: 0, friction: 8, tension: 80, delay: index * 80, useNativeDriver: true } as any),
    ]).start();
  }, []);

  return (
    <Animated.View style={{ opacity: anim, transform: [{ translateX: slideX }] }}>
      <View style={styles.resultCard}>
        <View style={styles.resultThumb}>
          <Text style={{ fontSize: 20 }}>{item.emoji}</Text>
        </View>
        <View style={styles.resultInfo}>
          <Text style={styles.resultName}>{item.name}</Text>
          <Text style={styles.resultMeta}>{details.filter(Boolean).join(' · ')}</Text>
          {item.isBestValue && !isDineout && (
            <StatusBadge label="Best value" variant="orange" style={{ marginTop: 4 }} />
          )}
        </View>
        <View style={styles.resultRight}>
          {item.price != null && (
            <Text style={styles.resultPrice}>₹{item.price}{isDineout ? '/person' : ''}</Text>
          )}
        </View>
      </View>
    </Animated.View>
  );
}

// ── Chat Bubble ───────────────────────────────────────────────────
function ChatBubble({ msg, isLatest }: { msg: ChatMessage; isLatest: boolean }) {
  const anim  = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0.92)).current;

  useEffect(() => {
    if (isLatest) {
      Animated.parallel([
        Animated.timing(anim,  { toValue: 1, duration: 300, useNativeDriver: true }),
        Animated.spring(scale, { toValue: 1, friction: 7, tension: 80, useNativeDriver: true } as any),
      ]).start();
    } else {
      anim.setValue(1);
      scale.setValue(1);
    }
  }, []);

  const isBot = msg.role === 'assistant';

  return (
    <Animated.View
      style={[
        styles.bubbleWrap,
        isBot ? styles.bubbleWrapBot : styles.bubbleWrapUser,
        { opacity: anim, transform: [{ scale }] },
      ]}
    >
      <View style={[styles.bubble, isBot ? styles.bubbleBot : styles.bubbleUser]}>
        {isBot && <Text style={styles.bubbleTag}>SAVVY</Text>}
        <Text style={[styles.bubbleText, isBot ? styles.bubbleTextBot : styles.bubbleTextUser]}>
          {msg.content}
        </Text>
        {msg.results && msg.results.length > 0 && (
          <View style={styles.resultsList}>
            <Text style={styles.resultsNote}>
              {msg.source === 'mock' ? 'Sample matches · not live availability' : 'Matches from Swiggy'}
            </Text>
            {msg.results.map((r, i) => <ResultCard key={r.id} item={r} index={i} isDineout={msg.intent === 'dineout'} />)}
          </View>
        )}
      </View>
    </Animated.View>
  );
}

// ── Typing indicator ──────────────────────────────────────────────
function TypingIndicator() {
  const dots = [useRef(new Animated.Value(0)).current, useRef(new Animated.Value(0)).current, useRef(new Animated.Value(0)).current];
  useEffect(() => {
    const anim = (dot: Animated.Value, delay: number) =>
      Animated.loop(Animated.sequence([
        Animated.timing(dot, { toValue: -5, duration: 300, delay, useNativeDriver: true }),
        Animated.timing(dot, { toValue: 0,  duration: 300, useNativeDriver: true }),
        Animated.delay(300),
      ])).start();
    dots.forEach((d, i) => anim(d, i * 150));
  }, []);
  return (
    <View style={styles.typingWrap}>
      <View style={styles.typingBubble}>
        {dots.map((d, i) => (
          <Animated.View key={i} style={[styles.typingDot, { transform: [{ translateY: d }] }]} />
        ))}
      </View>
    </View>
  );
}

// ── Main Screen ───────────────────────────────────────────────────
interface Props {
  onBack: () => void;
  onVoice?: () => void;
  onRecipeConfirmed?: (dish: string) => void;
}

export default function AIOrderScreen({ onBack, onVoice, onRecipeConfirmed }: Props) {
  const { messages, isChatLoading, sendMessage, clearChat } = useSavvyStore();
  const [input, setInput] = useState('');
  const listRef = useRef<FlatList>(null);
  const inputAnim = useRef(new Animated.Value(1)).current;

  const scrollToBottom = () => {
    setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 100);
  };

  useEffect(() => { scrollToBottom(); }, [messages, isChatLoading]);

  const handleSend = async () => {
    const text = input.trim();
    if (!text || isChatLoading) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setInput('');
    Keyboard.dismiss();
    // Animate input bar
    Animated.sequence([
      Animated.timing(inputAnim, { toValue: 0.97, duration: 80, useNativeDriver: true }),
      Animated.spring(inputAnim, { toValue: 1, friction: 5, tension: 200, useNativeDriver: true } as any),
    ]).start();
    const confirmedRecipe = await sendMessage(text);
    if (confirmedRecipe) onRecipeConfirmed?.(confirmedRecipe);
  };

  const handleQuickPrompt = (prompt: string) => {
    setInput(prompt);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };

  return (
    <View style={styles.root}>
      {/* ── Header ── */}
      <LinearGradient colors={Colors.gradientDark} style={styles.header}>
        <SafeAreaView edges={['top']} style={styles.headerInner}>
          <TouchableOpacity style={styles.backBtn} onPress={onBack}>
            <Svg width={13} height={13} viewBox="0 0 13 13" fill="none">
              <Path d="M9 2L4 6.5l5 4.5" stroke="rgba(255,255,255,0.7)" strokeWidth={1.6} strokeLinecap="round"/>
            </Svg>
          </TouchableOpacity>
          <View style={styles.headerInfo}>
            <Text style={styles.headerTitle}>Order Assistant</Text>
            <Text style={styles.headerSub}>Find the best food for you</Text>
          </View>
          <View style={styles.liveChip}>
            <View style={styles.liveDot} />
            <Text style={styles.liveText}>Active</Text>
          </View>
          <TouchableOpacity style={styles.clearBtn} onPress={clearChat} disabled={isChatLoading}>
            <ClearIcon />
          </TouchableOpacity>
        </SafeAreaView>
      </LinearGradient>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={0}
      >
        {/* ── Messages ── */}
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={m => m.id}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          renderItem={({ item, index }) => (
            <ChatBubble msg={item} isLatest={index === messages.length - 1} />
          )}
          ListFooterComponent={isChatLoading ? <TypingIndicator /> : null}
        />

        {/* ── Quick prompts ── */}
        {messages.length <= 1 && (
          <View>
            <FlatList
              horizontal
              data={QUICK_PROMPTS}
              keyExtractor={p => p}
              contentContainerStyle={styles.promptsRow}
              showsHorizontalScrollIndicator={false}
              renderItem={({ item }) => (
                <AnimatedPressable onPress={() => handleQuickPrompt(item)} style={styles.promptChip}>
                  <Text style={styles.promptText}>{item}</Text>
                </AnimatedPressable>
              )}
            />
          </View>
        )}

        {/* ── Input bar ── */}
        <Animated.View style={[styles.inputBar, { transform: [{ scale: inputAnim }] }]}>
          <View style={styles.inputField}>
            <TextInput
              style={styles.textInput}
              placeholder="Ask or speak..."
              placeholderTextColor="rgba(0,0,0,0.3)"
              value={input}
              onChangeText={setInput}
              onSubmitEditing={handleSend}
              returnKeyType="send"
              multiline
              maxLength={300}
            />
          </View>
          <TouchableOpacity style={styles.micBtn} onPress={onVoice}>
            <View style={styles.micBtnInner}>
              <MicIcon />
            </View>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.sendBtn, (!input.trim() || isChatLoading) && styles.sendBtnDisabled]}
            onPress={handleSend}
            disabled={!input.trim() || isChatLoading}
          >
            <LinearGradient colors={['#FF7A45', '#E8461A']} style={styles.sendGradient}>
              {isChatLoading
                ? <ActivityIndicator size="small" color="#fff" />
                : <SendIcon />}
            </LinearGradient>
          </TouchableOpacity>
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.offWhite },

  header: { paddingBottom: Spacing.md },
  headerInner: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: Spacing.lg, gap: 10,
  },
  backBtn: {
    width: 32, height: 32, borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.09)',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.13)',
    alignItems: 'center', justifyContent: 'center',
  },
  headerInfo:  { flex: 1 },
  headerTitle: { fontFamily: Typography.display, fontSize: 16, color: '#fff', letterSpacing: -0.3 },
  headerSub:   { fontFamily: Typography.regular, fontSize: 10, color: 'rgba(255,255,255,0.32)', marginTop: 1 },
  liveChip: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: 'rgba(16,185,129,0.12)',
    borderWidth: 1, borderColor: 'rgba(16,185,129,0.25)',
    borderRadius: Radius.full, paddingVertical: 4, paddingHorizontal: 10,
  },
  liveDot: {
    width: 5, height: 5, borderRadius: 3, backgroundColor: '#10B981',
  },
  liveText: { fontFamily: Typography.bold, fontSize: 10, color: '#059669' },
  clearBtn: {
    width: 28, height: 28, borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.07)',
    alignItems: 'center', justifyContent: 'center',
  },

  listContent: { paddingHorizontal: Spacing.md, paddingTop: Spacing.md, paddingBottom: Spacing.sm },

  bubbleWrap:     { marginBottom: 10 },
  bubbleWrapBot:  { alignItems: 'flex-start' },
  bubbleWrapUser: { alignItems: 'flex-end' },
  bubble: {
    maxWidth: W * 0.85,
    borderRadius: 18, padding: 12,
  },
  bubbleBot: {
    backgroundColor: 'rgba(255,255,255,0.82)',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.9)',
    borderBottomLeftRadius: 4,
    ...Platform.select({ ios: { shadowColor:'#000', shadowOffset:{width:0,height:2}, shadowOpacity:0.06, shadowRadius:6 }, android:{elevation:2} }),
  },
  bubbleUser: {
    backgroundColor: Colors.ink,
    borderBottomRightRadius: 4,
  },
  bubbleTag:      { fontFamily: Typography.bold, fontSize: 9, letterSpacing: 0.8, textTransform: 'uppercase', color: Colors.orange, marginBottom: 5 },
  bubbleText:     { fontFamily: Typography.regular, fontSize: 13, lineHeight: 19 },
  bubbleTextBot:  { color: Colors.ink },
  bubbleTextUser: { color: 'rgba(255,255,255,0.9)' },

  resultsList: { marginTop: Spacing.sm, gap: 7 },
  resultsNote: { fontFamily: Typography.regular, fontSize: 10.5, color: 'rgba(0,0,0,0.36)', marginBottom: 8 },

  resultCard: {
    backgroundColor: 'rgba(240,240,242,0.9)',
    borderRadius: 13, borderWidth: 1, borderColor: 'rgba(0,0,0,0.07)',
    padding: 10, flexDirection: 'row', alignItems: 'center', gap: 9,
  },
  resultThumb: {
    width: 42, height: 42, borderRadius: 12,
    backgroundColor: '#fff', borderWidth: 1, borderColor: 'rgba(0,0,0,0.06)',
    alignItems: 'center', justifyContent: 'center',
  },
  resultInfo:  { flex: 1, minWidth: 0 },
  resultName:  { fontFamily: Typography.semiBold, fontSize: 12, color: Colors.ink, letterSpacing: -0.2 },
  resultMeta:  { fontFamily: Typography.regular, fontSize: 10, color: Colors.textSecondary, marginTop: 2 },
  resultRight: { alignItems: 'flex-end' },
  resultPrice: { fontFamily: Typography.display, fontSize: 15, color: Colors.ink, letterSpacing: -0.3 },
  resultScore: { fontFamily: Typography.regular, fontSize: 10, color: 'rgba(0,0,0,0.28)', marginTop: 2 },

  typingWrap:   { paddingHorizontal: Spacing.md, paddingBottom: Spacing.sm },
  typingBubble: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: 'rgba(255,255,255,0.82)',
    borderRadius: 18, borderBottomLeftRadius: 4,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.9)',
    paddingHorizontal: 16, paddingVertical: 12,
    alignSelf: 'flex-start',
  },
  typingDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(0,0,0,0.28)' },

  promptsRow: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.sm, gap: 8 },
  promptChip: {
    backgroundColor: 'rgba(255,255,255,0.72)',
    borderRadius: Radius.full, borderWidth: 1, borderColor: 'rgba(255,255,255,0.88)',
    paddingVertical: 7, paddingHorizontal: 14,
  },
  promptText: { fontFamily: Typography.medium, fontSize: 12, color: Colors.ink },

  inputBar: {
    flexDirection: 'row', alignItems: 'flex-end', gap: 8,
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.sm,
    paddingBottom: Platform.OS === 'ios' ? Spacing.lg : Spacing.md,
    backgroundColor: 'rgba(240,240,242,0.92)',
    borderTopWidth: 1, borderColor: 'rgba(255,255,255,0.7)',
    ...Platform.select({ ios: { backdropFilter: 'blur(12px)' } }),
  },
  inputField: {
    flex: 1, minHeight: 42, maxHeight: 100,
    backgroundColor: 'rgba(255,255,255,0.8)',
    borderRadius: 21, borderWidth: 1, borderColor: 'rgba(255,255,255,0.9)',
    paddingHorizontal: 16, paddingVertical: 10,
    justifyContent: 'center',
  },
  textInput: {
    fontFamily: Typography.regular, fontSize: 13.5, color: Colors.ink,
    maxHeight: 80,
    ...Platform.select({ android: { paddingVertical: 0 } }),
  },
  micBtn:      { width: 42, height: 42, borderRadius: 21 },
  micBtnInner: {
    flex: 1, borderRadius: 21, backgroundColor: Colors.ink,
    alignItems: 'center', justifyContent: 'center',
  },
  sendBtn: { width: 42, height: 42, borderRadius: 21, overflow: 'hidden' },
  sendBtnDisabled: { opacity: 0.45 },
  sendGradient: { flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 21 },
});

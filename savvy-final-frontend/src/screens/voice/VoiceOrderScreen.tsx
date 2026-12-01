/**
 * VoiceOrderScreen — Speak your order → transcribe → AI intent → results
 * Uses Expo Audio for recording. Transcription is sent to the AI chat endpoint.
 * Works across all features: food order, grocery, recipe, offers.
 */
import React, { useState, useRef, useEffect } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity,
  ActivityIndicator, ScrollView, Animated, Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Audio } from 'expo-av';
import * as FileSystem from 'expo-file-system/legacy';
import * as Haptics from 'expo-haptics';
import { Colors, Typography, Radius } from '../../constants/theme';
import api from '../../services/api';

type Phase = 'idle' | 'recording' | 'processing' | 'result';

interface AIResult {
  intent: { intent: string; dish?: string; budget_inr?: number; dietary?: string };
  results: any[];
  reply?: string;
}

export default function VoiceOrderScreen({ onBack }: { onBack?: () => void }) {
  const [phase, setPhase]         = useState<Phase>('idle');
  const [transcript, setTranscript] = useState('');
  const [aiResult, setAIResult]   = useState<AIResult | null>(null);
  const [recording, setRecording] = useState<Audio.Recording | null>(null);
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const pulseLoop = useRef<Animated.CompositeAnimation | null>(null);

  useEffect(() => {
    if (phase === 'recording') {
      pulseLoop.current = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, { toValue: 1.25, duration: 700, useNativeDriver: true }),
          Animated.timing(pulseAnim, { toValue: 1, duration: 700, useNativeDriver: true }),
        ])
      );
      pulseLoop.current.start();
    } else {
      pulseLoop.current?.stop();
      pulseAnim.setValue(1);
    }
    return () => pulseLoop.current?.stop();
  }, [phase]);

  const startRecording = async () => {
    try {
      const { granted } = await Audio.requestPermissionsAsync();
      if (!granted) { Alert.alert('Permission needed', 'Microphone access is required for voice ordering.'); return; }

      await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true });
      const { recording: rec } = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY
      );
      setRecording(rec);
      setPhase('recording');
      setTranscript('');
      setAIResult(null);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch (err) {
      Alert.alert('Error', 'Could not start recording.');
    }
  };

  const stopRecording = async () => {
    if (!recording) return;
    setPhase('processing');
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      await recording.stopAndUnloadAsync();
      const uri = recording.getURI();
      setRecording(null);
      if (!uri) throw new Error('The recording could not be saved. Please try again.');
      const recognizedText = await transcribeAudio(uri);
      setTranscript(recognizedText);

      // Send to AI
      const { data } = await api.post('/ai/intent', {
        message: recognizedText,
        input_mode: 'voice',
      });
      setAIResult(data);
      setPhase('result');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err) {
      setRecording(null);
      setPhase('idle');
      Alert.alert(
        'Voice request failed',
        err instanceof Error ? err.message : 'Could not process your voice request. Please try again.'
      );
    }
  };

  // Transcribe recorded audio via backend (/api/v1/ai/transcribe → Groq Whisper / Gemini fallback)
  const transcribeAudio = async (uri: string): Promise<string> => {
    const audioBase64 = await FileSystem.readAsStringAsync(uri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    if (!audioBase64) throw new Error('No audio was recorded. Please try again.');
    if (audioBase64.length > 9_000_000) {
      throw new Error('That recording is too long. Please keep voice requests shorter.');
    }

    const { data } = await api.post<{ text: string }>('/ai/transcribe', {
      audio_base64: audioBase64,
      mime_type: 'audio/m4a',
    });
    if (!data?.text?.trim()) throw new Error('No speech was recognized. Please try again.');
    return data.text.trim();
  };

  const reset = () => {
    setPhase('idle');
    setTranscript('');
    setAIResult(null);
  };

  const intentLabel: Record<string, string> = {
    order_food: '🍜 Food Order',
    order_grocery: '🛒 Grocery',
    recipe: '🍳 Recipe',
    check_offers: '🎟️ Offers',
    general: '💬 General',
  };

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <View style={s.header}>
        {onBack && (
          <TouchableOpacity onPress={onBack} hitSlop={{ top:10,bottom:10,left:10,right:10 }}>
            <Text style={s.back}>←</Text>
          </TouchableOpacity>
        )}
        <Text style={s.title}>Voice Order</Text>
      </View>

      <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        {/* Mic area */}
        <View style={s.center}>
          <Animated.View style={[s.pulseRing, { transform: [{ scale: pulseAnim }], opacity: phase === 'recording' ? 0.3 : 0 }]} />
          <TouchableOpacity
            style={[s.mic, phase === 'recording' && s.micActive]}
            onPress={phase === 'idle' ? startRecording : phase === 'recording' ? stopRecording : reset}
            disabled={phase === 'processing'}
            activeOpacity={0.8}
          >
            {phase === 'processing'
              ? <ActivityIndicator color="#fff" size="large" />
              : <Text style={s.micEmoji}>{phase === 'recording' ? '⏹' : phase === 'result' ? '↺' : '🎤'}</Text>}
          </TouchableOpacity>

          <Text style={s.phaseLabel}>
            {phase === 'idle' && 'Tap to speak your order'}
            {phase === 'recording' && 'Listening... tap to stop'}
            {phase === 'processing' && 'Processing your voice...'}
            {phase === 'result' && 'Tap mic to try again'}
          </Text>

          {/* Examples */}
          {phase === 'idle' && (
            <View style={s.examples}>
              {[
                '"I want biryani, under ₹200"',
                '"Get me dal and rice from Instamart"',
                '"What coupons are available?"',
                '"I want to cook butter chicken tonight"',
              ].map((ex, i) => (
                <Text key={i} style={s.example}>{ex}</Text>
              ))}
            </View>
          )}
        </View>

        {/* Transcript */}
        {transcript ? (
          <View style={s.transcriptBox}>
            <Text style={s.transcriptLabel}>You said:</Text>
            <Text style={s.transcriptTxt}>"{transcript}"</Text>
          </View>
        ) : null}

        {/* AI Result */}
        {aiResult && phase === 'result' && (
          <View style={s.results}>
            {/* Intent chip */}
            <View style={s.intentRow}>
              <View style={s.intentChip}>
                <Text style={s.intentTxt}>{intentLabel[aiResult.intent?.intent] || '💬 Query'}</Text>
              </View>
              {aiResult.intent?.budget_inr && (
                <View style={s.budgetChip}>
                  <Text style={s.budgetTxt}>Budget ₹{aiResult.intent.budget_inr}</Text>
                </View>
              )}
            </View>

            {/* Results list */}
            {aiResult.results?.slice(0, 3).map((r: any, i: number) => (
              <View key={i} style={s.resultCard}>
                <View style={s.resultLeft}>
                  <Text style={s.resultName}>{r.name}</Text>
                  <Text style={s.resultMeta}>{r.cuisine || r.unit || ''}</Text>
                </View>
                <View style={s.resultRight}>
                  <Text style={s.resultPrice}>₹{r.price}</Text>
                  {r.rating && <Text style={s.resultRating}>⭐ {r.rating}</Text>}
                  {r.delivery_time_mins && <Text style={s.resultTime}>🕐 {r.delivery_time_mins}m</Text>}
                </View>
              </View>
            ))}

            {aiResult.reply && (
              <View style={s.replyBox}>
                <Text style={s.replyTxt}>{aiResult.reply}</Text>
              </View>
            )}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.offWhite },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 8, paddingBottom: 10 },
  back: { fontSize: 22, color: Colors.ink, marginRight: 10 },
  title: { fontFamily: Typography.bold, fontSize: 22, color: Colors.ink },
  center: { alignItems: 'center', paddingTop: 40, paddingBottom: 24 },
  pulseRing: { position: 'absolute', top: 40 - 30, width: 160, height: 160, borderRadius: 80, backgroundColor: Colors.orange },
  mic: { width: 100, height: 100, borderRadius: 50, backgroundColor: Colors.ink, alignItems: 'center', justifyContent: 'center', elevation: 8, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
  micActive: { backgroundColor: '#DC2626' },
  micEmoji: { fontSize: 40 },
  phaseLabel: { fontFamily: Typography.semiBold, fontSize: 15, color: Colors.ink, marginTop: 20, textAlign: 'center' },
  examples: { marginTop: 24, paddingHorizontal: 24, gap: 6 },
  example: { fontFamily: Typography.regular, fontSize: 12.5, color: Colors.textSecondary, textAlign: 'center', fontStyle: 'italic' },
  transcriptBox: { marginHorizontal: 16, backgroundColor: '#fff', borderRadius: Radius.md, padding: 14, borderWidth: 1, borderColor: Colors.border, marginBottom: 12 },
  transcriptLabel: { fontFamily: Typography.bold, fontSize: 11, color: Colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 4 },
  transcriptTxt: { fontFamily: Typography.semiBold, fontSize: 15, color: Colors.ink, fontStyle: 'italic' },
  results: { paddingHorizontal: 16, paddingBottom: 120 },
  intentRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  intentChip: { backgroundColor: Colors.ink, borderRadius: Radius.full, paddingHorizontal: 12, paddingVertical: 5 },
  intentTxt: { fontFamily: Typography.bold, fontSize: 12, color: '#fff' },
  budgetChip: { backgroundColor: Colors.orangeFade, borderRadius: Radius.full, paddingHorizontal: 12, paddingVertical: 5 },
  budgetTxt: { fontFamily: Typography.bold, fontSize: 12, color: Colors.orange },
  resultCard: { backgroundColor: '#fff', borderRadius: Radius.md, padding: 13, marginBottom: 8, flexDirection: 'row', justifyContent: 'space-between', borderWidth: 1, borderColor: Colors.border },
  resultLeft: { flex: 1 },
  resultName: { fontFamily: Typography.semiBold, fontSize: 14, color: Colors.ink },
  resultMeta: { fontFamily: Typography.regular, fontSize: 12, color: Colors.textSecondary, marginTop: 2 },
  resultRight: { alignItems: 'flex-end', gap: 2 },
  resultPrice: { fontFamily: Typography.bold, fontSize: 14, color: Colors.ink },
  resultRating: { fontFamily: Typography.regular, fontSize: 11.5, color: Colors.textSecondary },
  resultTime: { fontFamily: Typography.regular, fontSize: 11.5, color: Colors.textSecondary },
  replyBox: { backgroundColor: Colors.surface, borderRadius: Radius.md, padding: 14, marginTop: 8 },
  replyTxt: { fontFamily: Typography.regular, fontSize: 13.5, color: Colors.ink, lineHeight: 20 },
});

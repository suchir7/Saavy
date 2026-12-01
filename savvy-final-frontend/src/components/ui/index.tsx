import React, { useRef } from 'react';
import {
  View, Text, TouchableOpacity, TextInput, StyleSheet,
  Animated, ActivityIndicator, Platform, ViewStyle, TextStyle,
  StyleProp,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import * as Haptics from 'expo-haptics';
import { Colors, Typography, Radius, Spacing } from '../../constants/theme';

// ─── AnimatedPressable ────────────────────────────────────────────
interface AnimatedPressableProps {
  children: React.ReactNode;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  haptic?: 'light' | 'medium' | 'heavy';
  scale?: number;
}
export const AnimatedPressable: React.FC<AnimatedPressableProps> = ({
  children, onPress, style, haptic = 'light', scale = 0.97,
}) => {
  const anim = useRef(new Animated.Value(1)).current;
  const onIn  = () => Animated.spring(anim, { toValue: scale, useNativeDriver: true, friction: 6, tension: 300 }).start();
  const onOut = () => Animated.spring(anim, { toValue: 1,     useNativeDriver: true, friction: 6, tension: 300 }).start();
  const handlePress = () => {
    const feedback = {
      light: Haptics.ImpactFeedbackStyle.Light,
      medium: Haptics.ImpactFeedbackStyle.Medium,
      heavy: Haptics.ImpactFeedbackStyle.Heavy,
    }[haptic];
    Haptics.impactAsync(feedback);
    onPress();
  };
  return (
    <Animated.View style={[{ transform: [{ scale: anim }] }, style]}>
      <TouchableOpacity
        onPress={handlePress}
        onPressIn={onIn}
        onPressOut={onOut}
        activeOpacity={1}
      >
        {children}
      </TouchableOpacity>
    </Animated.View>
  );
};

// ─── OrangeButton ─────────────────────────────────────────────────
interface ButtonProps {
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  small?: boolean;
}
export const OrangeButton: React.FC<ButtonProps> = ({
  label, onPress, loading, disabled, style, small,
}) => {
  const anim = useRef(new Animated.Value(1)).current;
  const onIn  = () => Animated.spring(anim, { toValue: 0.97, useNativeDriver: true, friction: 6, tension: 300 }).start();
  const onOut = () => Animated.spring(anim, { toValue: 1,    useNativeDriver: true, friction: 6, tension: 300 }).start();
  return (
    <Animated.View style={[{ transform: [{ scale: anim }] }, style]}>
      <TouchableOpacity
        onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); onPress(); }}
        onPressIn={onIn}
        onPressOut={onOut}
        disabled={disabled || loading}
        activeOpacity={1}
      >
        <LinearGradient
          colors={['#FF7A45', '#E8461A']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[btnStyles.base, small && btnStyles.small, disabled && btnStyles.disabled]}
        >
          {loading
            ? <ActivityIndicator color="#fff" size="small" />
            : <Text style={[btnStyles.label, small && btnStyles.labelSm]}>{label}</Text>}
        </LinearGradient>
      </TouchableOpacity>
    </Animated.View>
  );
};

const btnStyles = StyleSheet.create({
  base: {
    height: 48, borderRadius: Radius.md,
    alignItems: 'center', justifyContent: 'center',
    ...Platform.select({
      ios: { shadowColor: '#E8461A', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.44, shadowRadius: 12 },
      android: { elevation: 6 },
    }),
  },
  small: { height: 38, borderRadius: Radius.sm },
  disabled: { opacity: 0.55 },
  label: { fontFamily: Typography.bold, fontSize: Typography.sizes.md, color: '#fff', letterSpacing: 0.2 },
  labelSm: { fontSize: Typography.sizes.sm },
});

// ─── DarkButton ───────────────────────────────────────────────────
export const DarkButton: React.FC<ButtonProps> = ({
  label, onPress, loading, disabled, style,
}) => {
  const anim = useRef(new Animated.Value(1)).current;
  const onIn  = () => Animated.spring(anim, { toValue: 0.97, useNativeDriver: true, friction: 6 }).start();
  const onOut = () => Animated.spring(anim, { toValue: 1,    useNativeDriver: true, friction: 6 }).start();
  return (
    <Animated.View style={[{ transform: [{ scale: anim }] }, style]}>
      <TouchableOpacity
        onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); onPress(); }}
        onPressIn={onIn} onPressOut={onOut}
        disabled={disabled || loading}
        activeOpacity={1}
        style={dkStyles.btn}
      >
        {loading
          ? <ActivityIndicator color="#fff" size="small" />
          : <Text style={dkStyles.label}>{label}</Text>}
      </TouchableOpacity>
    </Animated.View>
  );
};

const dkStyles = StyleSheet.create({
  btn: {
    height: 48, backgroundColor: Colors.ink, borderRadius: Radius.md,
    alignItems: 'center', justifyContent: 'center',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.22, shadowRadius: 8 },
      android: { elevation: 5 },
    }),
  },
  label: { fontFamily: Typography.bold, fontSize: Typography.sizes.md, color: '#fff', letterSpacing: 0.2 },
});

// ─── GhostButton ──────────────────────────────────────────────────
export const GhostButton: React.FC<ButtonProps> = ({ label, onPress, style }) => {
  if (Platform.OS === 'ios') {
    return (
      <TouchableOpacity
        onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); onPress(); }}
        activeOpacity={0.75}
        style={[ghStyles.btn, style as ViewStyle]}
      >
        <BlurView intensity={40} tint="light" style={ghStyles.blur}>
          <Text style={ghStyles.label}>{label}</Text>
        </BlurView>
      </TouchableOpacity>
    );
  }
  return (
    <TouchableOpacity
      onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); onPress(); }}
      activeOpacity={0.75}
      style={[ghStyles.btn, { backgroundColor: 'rgba(255,255,255,0.12)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.22)' }, style as ViewStyle]}
    >
      <Text style={ghStyles.label}>{label}</Text>
    </TouchableOpacity>
  );
};

const ghStyles = StyleSheet.create({
  btn: { height: 42, borderRadius: Radius.md, overflow: 'hidden' },
  blur: { flex: 1, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.22)', borderRadius: Radius.md },
  label: { fontFamily: Typography.medium, fontSize: 13, color: 'rgba(255,255,255,0.58)', letterSpacing: 0.1 },
});

// ─── SocialButton ─────────────────────────────────────────────────
interface SocialButtonProps {
  label: string;
  icon: React.ReactNode;
  onPress: () => void;
  dark?: boolean;
}
export const SocialButton: React.FC<SocialButtonProps> = ({ label, icon, onPress, dark }) => {
  const anim = useRef(new Animated.Value(1)).current;
  const onIn  = () => Animated.spring(anim, { toValue: 0.97, useNativeDriver: true, friction: 6 }).start();
  const onOut = () => Animated.spring(anim, { toValue: 1,    useNativeDriver: true, friction: 6 }).start();
  if (dark) {
    return (
      <Animated.View style={{ transform: [{ scale: anim }] }}>
        <TouchableOpacity onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); onPress(); }} onPressIn={onIn} onPressOut={onOut} activeOpacity={1} style={socStyles.dark}>
          {icon}
          <Text style={socStyles.darkLabel}>{label}</Text>
        </TouchableOpacity>
      </Animated.View>
    );
  }
  const Inner = (
    <TouchableOpacity onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); onPress(); }} onPressIn={onIn} onPressOut={onOut} activeOpacity={1} style={socStyles.light}>
      {icon}
      <Text style={socStyles.lightLabel}>{label}</Text>
    </TouchableOpacity>
  );
  return <Animated.View style={{ transform: [{ scale: anim }] }}>{Inner}</Animated.View>;
};

const socStyles = StyleSheet.create({
  dark: {
    height: 48, backgroundColor: Colors.ink, borderRadius: Radius.md,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10,
    marginBottom: 10,
    ...Platform.select({ ios: { shadowColor:'#000', shadowOffset:{width:0,height:3}, shadowOpacity:0.22, shadowRadius:8 }, android:{elevation:5} }),
  },
  darkLabel: { fontFamily: Typography.semiBold, fontSize: 13.5, color: '#fff' },
  light: {
    height: 48, backgroundColor: 'rgba(255,255,255,0.72)',
    borderRadius: Radius.md, borderWidth: 1, borderColor: 'rgba(255,255,255,0.88)',
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10,
    marginBottom: 10,
    ...Platform.select({ ios: { shadowColor:'#000', shadowOffset:{width:0,height:2}, shadowOpacity:0.06, shadowRadius:6 }, android:{elevation:3} }),
  },
  lightLabel: { fontFamily: Typography.semiBold, fontSize: 13.5, color: Colors.ink },
});

// ─── GlassInput ───────────────────────────────────────────────────
interface InputProps {
  label?: string;
  placeholder?: string;
  value: string;
  onChangeText: (t: string) => void;
  secureTextEntry?: boolean;
  keyboardType?: 'default' | 'email-address' | 'numeric';
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  rightElement?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}
export const GlassInput: React.FC<InputProps> = ({
  label, placeholder, value, onChangeText, secureTextEntry,
  keyboardType = 'default', autoCapitalize = 'sentences', rightElement, style,
}) => (
  <View style={[inpStyles.wrap, style as ViewStyle]}>
    {label && <Text style={inpStyles.label}>{label}</Text>}
    <View style={inpStyles.field}>
      <TextInput
        style={inpStyles.input}
        placeholder={placeholder}
        placeholderTextColor="rgba(0,0,0,0.3)"
        value={value}
        onChangeText={onChangeText}
        secureTextEntry={secureTextEntry}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        autoCorrect={false}
      />
      {rightElement && <View style={inpStyles.right}>{rightElement}</View>}
    </View>
  </View>
);

const inpStyles = StyleSheet.create({
  wrap: { marginBottom: 11 },
  label: {
    fontFamily: Typography.semiBold, fontSize: 11,
    color: 'rgba(0,0,0,0.44)', letterSpacing: 0.3, marginBottom: 5,
    textTransform: 'uppercase',
  },
  field: {
    height: 46, backgroundColor: 'rgba(255,255,255,0.72)',
    borderRadius: Radius.md, borderWidth: 1, borderColor: 'rgba(255,255,255,0.88)',
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14,
    ...Platform.select({ ios: { shadowColor:'#000', shadowOffset:{width:0,height:1}, shadowOpacity:0.05, shadowRadius:4 }, android:{elevation:2} }),
  },
  input: {
    flex: 1, fontFamily: Typography.regular, fontSize: 13.5,
    color: Colors.ink, height: '100%',
  },
  right: { marginLeft: 8 },
});

// ─── CheckBox ─────────────────────────────────────────────────────
interface CheckBoxProps {
  checked: boolean;
  onToggle: () => void;
  label: React.ReactNode;
}
export const CheckBox: React.FC<CheckBoxProps> = ({ checked, onToggle, label }) => {
  const scale = useRef(new Animated.Value(1)).current;
  const handlePress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    Animated.sequence([
      Animated.spring(scale, { toValue: 0.85, useNativeDriver: true, friction: 6 }),
      Animated.spring(scale, { toValue: 1,    useNativeDriver: true, friction: 6 }),
    ]).start();
    onToggle();
  };
  return (
    <TouchableOpacity onPress={handlePress} activeOpacity={0.8} style={cbStyles.row}>
      <Animated.View style={[cbStyles.box, checked && cbStyles.checked, { transform: [{ scale }] }]}>
        {checked && <View style={cbStyles.tick} />}
      </Animated.View>
      <View style={{ flex: 1 }}>{label}</View>
    </TouchableOpacity>
  );
};

const cbStyles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginVertical: 8 },
  box: {
    width: 20, height: 20, borderRadius: 6,
    backgroundColor: 'rgba(255,255,255,0.7)',
    borderWidth: 1.5, borderColor: 'rgba(0,0,0,0.14)',
    alignItems: 'center', justifyContent: 'center', marginTop: 1,
  },
  checked: { backgroundColor: Colors.orange, borderColor: Colors.orangeDark },
  tick: { width: 10, height: 10, borderRadius: 3, backgroundColor: '#fff' },
});

// ─── StatusBadge ──────────────────────────────────────────────────
interface BadgeProps {
  label: string;
  variant: 'success' | 'warning' | 'error' | 'info' | 'orange';
  style?: StyleProp<ViewStyle>;
}
export const StatusBadge: React.FC<BadgeProps> = ({ label, variant, style }) => {
  const map = {
    success: { bg: Colors.greenPale,  text: Colors.green  },
    warning: { bg: Colors.amberPale,  text: Colors.amber  },
    error:   { bg: Colors.redPale,    text: Colors.red    },
    info:    { bg: Colors.purplePale, text: Colors.purple },
    orange:  { bg: Colors.orangePale, text: Colors.orange },
  };
  const { bg, text } = map[variant];
  return (
    <View style={[bdgStyles.base, { backgroundColor: bg }, style as ViewStyle]}>
      <Text style={[bdgStyles.txt, { color: text }]}>{label}</Text>
    </View>
  );
};

const bdgStyles = StyleSheet.create({
  base: { borderRadius: Radius.full, paddingHorizontal: 9, paddingVertical: 3, alignSelf: 'flex-start' },
  txt: { fontFamily: Typography.bold, fontSize: 9.5, letterSpacing: 0.2 },
});

// ─── Divider with label ───────────────────────────────────────────
export const OrDivider: React.FC<{ label?: string }> = ({ label = 'or' }) => (
  <View style={divStyles.row}>
    <View style={divStyles.line} />
    <Text style={divStyles.txt}>{label}</Text>
    <View style={divStyles.line} />
  </View>
);

const divStyles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 14 },
  line: { flex: 1, height: 1, backgroundColor: 'rgba(0,0,0,0.07)' },
  txt: { fontFamily: Typography.medium, fontSize: 11, color: 'rgba(0,0,0,0.3)' },
});

import { Dimensions, Platform } from 'react-native';

export const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

export const Colors = {
  // Core
  ink:        '#101B2D',
  ink2:       '#1B2A42',
  white:      '#FFFFFF',
  offWhite:   '#F4F6F9',
  surface:    '#FFFFFF',

  // Orange — primary brand accent
  orange:     '#FF6428',
  orangeLight:'#FF7A45',
  orangeDark: '#E8461A',
  orangePale: '#FFF0EA',
  orangeFade: 'rgba(255,100,40,0.12)',

  // Semantic — full set used across all screens
  green:      '#059669',
  greenPale:  '#ECFDF5',
  amber:      '#D97706',
  amberPale:  '#FFF8ED',
  red:        '#E11D48',
  redPale:    '#FFF1F2',
  purple:     '#7C3AED',
  purplePale: '#F5F3FF',
  blue:       '#3B82F6',
  bluePale:   '#EFF6FF',

  // Text
  textPrimary:    '#101B2D',
  textSecondary:  'rgba(16,27,45,0.58)',
  textTertiary:   'rgba(16,27,45,0.38)',
  textOnDark:     '#FFFFFF',
  textOnDarkMuted:'rgba(255,255,255,0.45)',

  // Border — unified alias (was missing, caused crashes in all new screens)
  border:        'rgba(16,27,45,0.09)',
  borderLight:   'rgba(255,255,255,0.70)',
  borderMid:     'rgba(16,27,45,0.09)',

  // Glass
  glassWhite:   'rgba(255,255,255,0.22)',
  glassDark:    'rgba(12,12,14,0.55)',
  glassOverlay: 'rgba(255,255,255,0.72)',

  // Gradients
  gradientOrange: ['#FF7A45', '#E8461A'] as const,
  gradientDark:   ['#101B2D', '#1B2A42'] as const,
  gradientSplash: ['#101B2D', '#1B2A42'] as const,

  transparent: 'transparent',
};

export const Typography = {
  // DM Sans — UI text
  regular:  'DMSans_400Regular',
  medium:   'DMSans_500Medium',
  semiBold: 'DMSans_600SemiBold',
  bold:     'DMSans_700Bold',

  // Fraunces — display/numbers
  display:       'Fraunces_600SemiBold',
  displayItalic: 'Fraunces_400Regular_Italic',

  sizes: {
    xs:   10, sm: 11, base: 13, md: 14,
    lg:   16, xl: 18, '2xl': 20, '3xl': 24,
    '4xl':28, '5xl': 34,
  },
};

export const Spacing = {
  xs: 4, sm: 8, md: 12, lg: 16,
  xl: 20, '2xl': 24, '3xl': 32, '4xl': 40, '5xl': 48,
};

export const Radius = {
  sm: 8, md: 12, lg: 16, xl: 20, '2xl': 24, full: 999,
};

export const Shadows = {
  card: Platform.select({
    ios:     { shadowColor:'#000', shadowOffset:{width:0,height:2}, shadowOpacity:0.07, shadowRadius:8 },
    android: { elevation: 3 },
  }),
  strong: Platform.select({
    ios:     { shadowColor:'#000', shadowOffset:{width:0,height:8}, shadowOpacity:0.14, shadowRadius:20 },
    android: { elevation: 8 },
  }),
  orange: Platform.select({
    ios:     { shadowColor:'#E8461A', shadowOffset:{width:0,height:4}, shadowOpacity:0.45, shadowRadius:12 },
    android: { elevation: 6 },
  }),
  glass: Platform.select({
    ios:     { shadowColor:'#000', shadowOffset:{width:0,height:4}, shadowOpacity:0.09, shadowRadius:16 },
    android: { elevation: 4 },
  }),
};

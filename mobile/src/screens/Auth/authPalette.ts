import { useTheme } from '../../hooks/useTheme';

/**
 * Colours for the redesigned auth screens (login, OTP, verification pending),
 * taken from the AnnaDatha Figma design. The brand greens stay fixed in both
 * themes; surfaces and text follow the app theme in dark mode.
 */
export interface AuthPalette {
  pageBg: string;
  brandDark: string;
  primary: string;
  surface: string;
  surfaceMuted: string;
  boxEmpty: string;
  border: string;
  text: string;
  textSecondary: string;
  textTertiary: string;
  amber: string;
  amberSoft: string;
  amberText: string;
}

const LIGHT: AuthPalette = {
  pageBg: '#F6F5EF',
  brandDark: '#0B3B27',
  primary: '#006239',
  surface: '#FFFFFF',
  surfaceMuted: '#F1F5EE',
  boxEmpty: '#FAF9F5',
  border: '#E4E2D8',
  text: '#14201A',
  textSecondary: '#55605A',
  textTertiary: '#6B746E',
  amber: '#F2B544',
  amberSoft: '#FFF3D6',
  amberText: '#8A5A00',
};

export function useAuthPalette(): AuthPalette {
  const { theme } = useTheme();
  if (theme.theme !== 'dark') return LIGHT;
  const c = theme.colors;
  return {
    ...LIGHT,
    pageBg: c.background,
    surface: c.surface,
    surfaceMuted: c.surfaceVariant,
    boxEmpty: c.surfaceVariant,
    border: c.borderSubtle,
    text: c.text,
    textSecondary: c.textSecondary,
    textTertiary: c.textTertiary,
    amberSoft: '#3A2D0E',
    amberText: '#F2D9A0',
  };
}

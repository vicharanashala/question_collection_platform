import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

interface AnnaDathaMarkProps {
  size?: number;
  /** "light" = cream disc with a dark leaf (for dark backgrounds); "dark" = dark-green disc with a cream leaf. */
  variant?: 'light' | 'dark';
}

const CREAM = '#F1F5EE';
const FOREST = '#0B3B27';
const AMBER = '#F2B544';

/** AnnaDatha logo mark, drawn from the Figma design's vector paths. */
export function AnnaDathaMark({ size = 44, variant = 'light' }: AnnaDathaMarkProps) {
  const disc = variant === 'light' ? CREAM : FOREST;
  const leaf = variant === 'light' ? FOREST : CREAM;
  return (
    <Svg width={size} height={size} viewBox="0 0 44 44" accessibilityLabel="AnnaDatha">
      <Circle cx={22} cy={22} r={22} fill={disc} />
      <Path d="M14 30C14 21 20 15 30 14C29 24 23 30 14 30Z" fill={leaf} />
      <Path d="M14 30L23 21" stroke={disc} strokeWidth={1.6} strokeLinecap="round" />
      <Circle cx={33} cy={11} r={3.5} fill={AMBER} />
    </Svg>
  );
}

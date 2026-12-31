import React from 'react';
import { Image } from 'react-native';

interface AnnaDathaMarkProps {
  size?: number;
  /** Kept for backwards compatibility with callers; the brand PNG is used on all backgrounds. */
  variant?: 'light' | 'dark';
}

const logoSource = require('../../../assets/logo.png');

/** AnnaDatha brand logo. */
export function AnnaDathaMark({ size = 44 }: AnnaDathaMarkProps) {
  return (
    <Image
      source={logoSource}
      style={{ width: size, height: size }}
      resizeMode="contain"
      accessibilityLabel="AnnaDatha"
    />
  );
}

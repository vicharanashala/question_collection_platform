import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

/** Faint contour lines from the Figma brand panel, drawn behind the header content. */
export function AuthWaves({ width = 420, height = 240 }: { width?: number; height?: number }) {
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: 0.14 }]}>
      <Svg width={width} height={height} viewBox="0 0 640 380" preserveAspectRatio="xMidYMax slice">
        <Path d="M0 380C160 300 320 300 640 380" stroke="#CFE3D4" strokeWidth={2} fill="none" />
        <Path d="M0 320C160 240 320 240 640 320" stroke="#CFE3D4" strokeWidth={2} fill="none" />
        <Path d="M0 260C160 180 320 180 640 260" stroke="#CFE3D4" strokeWidth={2} fill="none" />
      </Svg>
    </View>
  );
}

import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Camera, FileText, Mic, Paperclip } from 'lucide-react-native';
import { useTheme } from '@core/theme/ThemeContext';
import { Card } from '@core/ui';
import type { CaptureMode } from '@store/slices/captureSlice';

export interface QuickCaptureBarProps {
  readonly onCapture: (mode: CaptureMode) => void;
}

const CAPTURE_ACTIONS: readonly {
  readonly mode: CaptureMode;
  readonly label: string;
  readonly testID: string;
}[] = [
  { mode: 'note', label: 'Note', testID: 'quick-capture-note' },
  { mode: 'voice', label: 'Voice', testID: 'quick-capture-voice' },
  { mode: 'camera', label: 'Receipt', testID: 'quick-capture-camera' },
  { mode: 'file', label: 'File', testID: 'quick-capture-file' },
];

export function QuickCaptureBar({ onCapture }: QuickCaptureBarProps): React.JSX.Element {
  const { colors, radii, spacing, touchTarget, typography } = useTheme();

  const renderIcon = (mode: CaptureMode) => {
    switch (mode) {
      case 'note':
        return <FileText size={18} color={colors.accent.violetSoft} />;
      case 'voice':
        return <Mic size={18} color={colors.accent.blueSoft} />;
      case 'camera':
        return <Camera size={18} color={colors.epistemic.verified} />;
      case 'file':
        return <Paperclip size={18} color={colors.epistemic.inference} />;
    }
  };

  return (
    <Card testID="quick-capture-bar">
      <Text
        allowFontScaling
        style={[typography.micro, { color: colors.text.muted, marginBottom: spacing.sm }]}
      >
        QUICK CAPTURE
      </Text>
      <View style={[styles.row, { gap: spacing.sm }]}>
        {CAPTURE_ACTIONS.map((item) => (
          <Pressable
            key={item.mode}
            testID={item.testID}
            onPress={() => onCapture(item.mode)}
            accessibilityRole="button"
            accessibilityLabel={`Capture ${item.label}`}
            style={({ pressed }) => [
              styles.actionBtn,
              {
                minHeight: touchTarget.min,
                borderRadius: radii.md,
                backgroundColor: colors.bg.elevated,
                borderColor: colors.border.hairline,
                opacity: pressed ? 0.85 : 1,
                paddingVertical: spacing.sm,
                paddingHorizontal: spacing.xs,
              },
            ]}
          >
            {renderIcon(item.mode)}
            <Text
              allowFontScaling
              numberOfLines={1}
              style={[
                typography.caption,
                { color: colors.text.primary, marginTop: spacing.xs },
              ]}
            >
              {item.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  actionBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
});

import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Camera, FileUp, Mic, PenLine, Plus } from 'lucide-react-native';
import { useTheme } from '@core/theme/ThemeContext';
import { Card } from '@core/ui';
import type { CaptureMode } from '@store/slices/captureSlice';

export interface QuickCaptureBarProps {
  readonly onCapture: (mode: CaptureMode) => void;
  readonly testID?: string;
}

interface QuickActionItem {
  readonly mode: CaptureMode;
  readonly label: string;
  readonly accessibilityLabel: string;
  readonly testID: string;
  readonly Icon: typeof Camera;
}

const QUICK_ACTIONS: readonly QuickActionItem[] = [
  {
    mode: 'camera',
    label: 'Camera',
    accessibilityLabel: 'Capture photo or receipt with camera',
    testID: 'quick-capture-camera',
    Icon: Camera,
  },
  {
    mode: 'voice',
    label: 'Voice',
    accessibilityLabel: 'Record voice memo',
    testID: 'quick-capture-voice',
    Icon: Mic,
  },
  {
    mode: 'note',
    label: 'Text',
    accessibilityLabel: 'Write text note',
    testID: 'quick-capture-text',
    Icon: PenLine,
  },
  {
    mode: 'file',
    label: 'File',
    accessibilityLabel: 'Import document or PDF',
    testID: 'quick-capture-file',
    Icon: FileUp,
  },
];

export function QuickCaptureBar({
  onCapture,
  testID = 'quick-capture-bar',
}: QuickCaptureBarProps): React.JSX.Element {
  const { colors, radii, spacing, touchTarget, typography } = useTheme();

  return (
    <Card elevated testID={testID}>
      <Pressable
        testID="quick-capture-universal-cta"
        onPress={() => onCapture('note')}
        accessibilityRole="button"
        accessibilityLabel="Universal Capture: capture a note, voice memo, receipt, or file"
        style={[
          styles.primaryCta,
          {
            minHeight: touchTarget.min,
            borderRadius: radii.md,
            backgroundColor: colors.accent.violet,
            paddingHorizontal: spacing.lg,
            paddingVertical: spacing.md,
          },
        ]}
      >
        <Plus size={20} color="#FFFFFF" />
        <Text
          allowFontScaling
          style={[typography.body, styles.primaryCtaText, { marginLeft: spacing.sm }]}
        >
          Universal Capture
        </Text>
      </Pressable>

      <View style={[styles.actionsRow, { marginTop: spacing.md, gap: spacing.sm }]}>
        {QUICK_ACTIONS.map(({ mode, label, accessibilityLabel, testID: actionTestId, Icon }) => (
          <Pressable
            key={mode}
            testID={actionTestId}
            onPress={() => onCapture(mode)}
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel}
            style={[
              styles.actionButton,
              {
                minHeight: touchTarget.min,
                borderRadius: radii.md,
                backgroundColor: colors.bg.subtle,
                borderColor: colors.border.hairline,
                paddingVertical: spacing.sm,
                paddingHorizontal: spacing.xs,
              },
            ]}
          >
            <Icon size={18} color={colors.accent.violetSoft} />
            <Text
              allowFontScaling
              numberOfLines={1}
              style={[
                typography.caption,
                { color: colors.text.primary, marginTop: spacing.xs },
              ]}
            >
              {label}
            </Text>
          </Pressable>
        ))}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  primaryCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryCtaText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  actionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  actionButton: {
    flex: 1,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

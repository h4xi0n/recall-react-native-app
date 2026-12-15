import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { ShieldAlert } from 'lucide-react-native';
import { useTheme } from '@core/theme/ThemeContext';
import { Button, Card, Chip } from '@core/ui';
import type { HitlApprovalCard as HitlCardModel } from '@services/ai/types';

export interface HitlApprovalCardProps {
  readonly card: HitlCardModel;
  readonly status: 'pending' | 'approved' | 'dismissed' | 'error';
  readonly errorMessage?: string | null;
  readonly onApprove: (
    approvalId: string,
    editedFields?: Record<string, string>,
  ) => void;
  readonly onDismiss: (approvalId: string) => void;
}

export function HitlApprovalCard({
  card,
  status,
  errorMessage,
  onApprove,
  onDismiss,
}: HitlApprovalCardProps): React.JSX.Element {
  const { colors, radii, spacing, touchTarget, typography } = useTheme();
  const [editedValues, setEditedValues] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const field of card.payload_preview.fields) {
      init[field.key] = field.value;
    }
    return init;
  });

  const riskColor =
    card.risk_level === 'high'
      ? colors.status.error
      : card.risk_level === 'medium'
        ? colors.epistemic.inference
        : colors.epistemic.evidence;

  return (
    <Card
      elevated
      testID={`hitl-card-${card.approval_id}`}
      style={{
        borderColor: status === 'pending' ? riskColor : colors.border.hairline,
        marginBottom: spacing.sm,
      }}
    >
      <View style={styles.headerRow}>
        <View style={styles.titleRow}>
          <ShieldAlert size={16} color={riskColor} />
          <Text
            allowFontScaling
            style={[typography.title, { color: colors.text.primary, marginLeft: spacing.xs }]}
          >
            {card.title}
          </Text>
        </View>
        <Chip label={`${card.risk_level.toUpperCase()} RISK`} />
      </View>

      <Text
        allowFontScaling
        style={[typography.body, { color: colors.text.secondary, marginTop: spacing.xs }]}
      >
        {card.summary}
      </Text>

      <View style={{ marginTop: spacing.sm, gap: spacing.xs }}>
        {card.payload_preview.fields.map((field) => (
          <View key={field.key} style={styles.fieldRow}>
            <Text
              allowFontScaling
              style={[typography.caption, { color: colors.text.muted, minWidth: 84 }]}
            >
              {field.key}
            </Text>
            {status === 'pending' ? (
              <TextInput
                value={editedValues[field.key] ?? field.value}
                onChangeText={(val) =>
                  setEditedValues((prev) => ({ ...prev, [field.key]: val }))
                }
                editable
                testID={`hitl-field-${card.approval_id}-${field.key}`}
                style={[
                  typography.body,
                  styles.fieldInput,
                  {
                    color: colors.text.primary,
                    backgroundColor: colors.bg.surface,
                    borderColor: colors.border.hairline,
                    borderRadius: radii.sm,
                    minHeight: touchTarget.min,
                    paddingHorizontal: spacing.sm,
                  },
                ]}
              />
            ) : (
              <Text
                allowFontScaling
                style={[typography.body, { color: colors.text.primary, flex: 1 }]}
              >
                {editedValues[field.key] ?? field.value}
              </Text>
            )}
          </View>
        ))}
      </View>

      {errorMessage ? (
        <Text
          allowFontScaling
          style={[typography.caption, { color: colors.status.error, marginTop: spacing.xs }]}
        >
          {errorMessage}
        </Text>
      ) : null}

      {status === 'pending' ? (
        <View style={[styles.actionsRow, { marginTop: spacing.md, gap: spacing.sm }]}>
          <Button
            label="Dismiss"
            variant="ghost"
            onPress={() => onDismiss(card.approval_id)}
            testID={`hitl-dismiss-${card.approval_id}`}
          />
          <Button
            label="Approve"
            variant={card.risk_level === 'high' ? 'danger' : 'primary'}
            onPress={() => onApprove(card.approval_id, editedValues)}
            testID={`hitl-approve-${card.approval_id}`}
          />
        </View>
      ) : (
        <Text
          allowFontScaling
          style={[
            typography.micro,
            {
              color:
                status === 'approved'
                  ? colors.epistemic.verified
                  : colors.text.muted,
              marginTop: spacing.sm,
            },
          ]}
        >
          {status.toUpperCase()}
        </Text>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  fieldRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  fieldInput: {
    flex: 1,
    borderWidth: 1,
  },
  actionsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
});

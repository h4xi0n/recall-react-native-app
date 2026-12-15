import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '@core/theme/ThemeContext';
import { Button, Card } from '@core/ui';
import {
  HitlApprovalCardSchema,
  type HitlApprovalCard as HitlApprovalCardModel,
} from '@services/ai/schemas';
import type {
  HitlCardResolutionStatus,
  HitlPayloadField,
} from '../hooks/useChatSession';

export interface HitlApprovalCardProps {
  readonly card: HitlApprovalCardModel;
  readonly status: HitlCardResolutionStatus;
  readonly errorMessage?: string | null;
  readonly onApprove: (
    approvalId: string,
    editedFields?: readonly HitlPayloadField[],
  ) => void;
  readonly onDismiss: (approvalId: string) => void;
  readonly testID?: string;
}

export function HitlApprovalCard({
  card,
  status,
  errorMessage,
  onApprove,
  onDismiss,
  testID,
}: HitlApprovalCardProps): React.JSX.Element | null {
  const { colors, radii, spacing, touchTarget, typography } = useTheme();
  const [isEditing, setIsEditing] = useState(false);
  const [draftFields, setDraftFields] = useState<HitlPayloadField[]>(() =>
    (card?.payload_preview?.fields ?? []).map((f) => ({ ...f })),
  );

  useEffect(() => {
    setDraftFields((card?.payload_preview?.fields ?? []).map((f) => ({ ...f })));
    setIsEditing(false);
  }, [card]);

  const handleFieldChange = useCallback((key: string, nextValue: string) => {
    setDraftFields((prev) =>
      prev.map((field) =>
        field.key === key ? { ...field, value: nextValue } : field,
      ),
    );
  }, []);

  const handleApprovePress = useCallback(() => {
    onApprove(card.approval_id, isEditing ? draftFields : undefined);
    setIsEditing(false);
  }, [card?.approval_id, draftFields, isEditing, onApprove]);

  const handleDismissPress = useCallback(() => {
    setIsEditing(false);
    onDismiss(card.approval_id);
  }, [card?.approval_id, onDismiss]);

  const parsed = HitlApprovalCardSchema.safeParse(card);
  if (!parsed.success) {
    return null;
  }

  const riskColor = (() => {
    switch (card.risk_level) {
      case 'high':
        return colors.status.error;
      case 'medium':
        return colors.epistemic.inference;
      case 'low':
        return colors.epistemic.evidence;
    }
  })();

  return (
    <Card
      elevated
      testID={testID ?? `hitl-card-${card.approval_id}`}
      style={[
        styles.container,
        {
          borderColor: riskColor,
          marginBottom: spacing.md,
        },
      ]}
    >
      <View style={styles.headerRow}>
        <Text
          allowFontScaling
          style={[
            typography.micro,
            { color: riskColor },
          ]}
        >
          {`APPROVAL · ${card.risk_level.toUpperCase()} RISK`}
        </Text>
        {card.requires_explicit_confirm ? (
          <Text
            allowFontScaling
            style={[typography.micro, { color: colors.text.muted }]}
          >
            CONFIRM REQUIRED
          </Text>
        ) : null}
      </View>

      <Text
        allowFontScaling
        style={[
          typography.title,
          { color: colors.text.primary, marginTop: spacing.xs },
        ]}
      >
        {card.title}
      </Text>

      <Text
        allowFontScaling
        style={[
          typography.body,
          { color: colors.text.secondary, marginTop: spacing.xs },
        ]}
      >
        {card.summary}
      </Text>

      <View
        style={[
          styles.previewBox,
          {
            backgroundColor: colors.bg.subtle,
            borderColor: colors.border.hairline,
            borderRadius: radii.md,
            padding: spacing.md,
            marginTop: spacing.md,
          },
        ]}
      >
        <Text
          allowFontScaling
          style={[
            typography.micro,
            { color: colors.text.muted, marginBottom: spacing.xs },
          ]}
        >
          {card.payload_preview.label.toUpperCase()}
        </Text>

        {draftFields.map((field) => (
          <View key={field.key} style={styles.fieldRow}>
            <Text
              allowFontScaling
              style={[typography.caption, { color: colors.text.secondary }]}
            >
              {field.key}
            </Text>
            {isEditing && status === 'pending' ? (
              <TextInput
                value={field.value}
                onChangeText={(val) => handleFieldChange(field.key, val)}
                allowFontScaling
                accessibilityLabel={`Edit ${field.key}`}
                testID={`hitl-edit-input-${field.key}`}
                style={[
                  typography.body,
                  styles.editInput,
                  {
                    color: colors.text.primary,
                    borderColor: colors.border.focus,
                    backgroundColor: colors.bg.canvas,
                    borderRadius: radii.sm,
                    minHeight: touchTarget.min,
                    paddingHorizontal: spacing.sm,
                  },
                ]}
              />
            ) : (
              <Text
                allowFontScaling
                style={[
                  typography.body,
                  typography.tabularNums,
                  { color: colors.text.primary },
                ]}
              >
                {field.value}
              </Text>
            )}
          </View>
        ))}
      </View>

      {errorMessage ? (
        <Text
          allowFontScaling
          style={[
            typography.caption,
            { color: colors.status.error, marginTop: spacing.sm },
          ]}
        >
          {errorMessage}
        </Text>
      ) : null}

      {status === 'pending' ? (
        <View style={[styles.actionsRow, { marginTop: spacing.md, gap: spacing.sm }]}>
          <Button
            label={isEditing ? 'Confirm' : 'Approve'}
            variant="primary"
            onPress={handleApprovePress}
            testID={`hitl-approve-${card.approval_id}`}
            style={styles.actionBtn}
          />
          <Button
            label={isEditing ? 'Cancel Edit' : 'Edit'}
            variant="secondary"
            onPress={() => setIsEditing((prev) => !prev)}
            testID={`hitl-edit-${card.approval_id}`}
            style={styles.actionBtn}
          />
          <Button
            label="Dismiss"
            variant="ghost"
            onPress={handleDismissPress}
            testID={`hitl-dismiss-${card.approval_id}`}
            style={styles.actionBtn}
          />
        </View>
      ) : (
        <Text
          allowFontScaling
          testID={`hitl-status-${card.approval_id}`}
          style={[
            typography.caption,
            {
              color:
                status === 'approved'
                  ? colors.epistemic.verified
                  : colors.text.muted,
              marginTop: spacing.md,
            },
          ]}
        >
          {status === 'approved' ? 'Approved and applied' : 'Dismissed'}
        </Text>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  container: {
    borderWidth: 1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  previewBox: {
    borderWidth: 1,
  },
  fieldRow: {
    marginTop: 6,
  },
  editInput: {
    borderWidth: 1,
    marginTop: 4,
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  actionBtn: {
    flex: 1,
  },
});

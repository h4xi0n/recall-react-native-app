import React, { useCallback, useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { RootStackScreenProps } from '@app/navigation/types';
import { useTheme } from '@core/theme/ThemeContext';
import { Button, Card, Chip } from '@core/ui';
import { getOutboxCounts, type OutboxCounts } from '@db/repositories/outboxRepository';
import { createAiService } from '@services/ai/aiServiceFactory';
import type { HealthStatus } from '@services/ai/schemas';
import {
  getAiMode,
  getCloudSyncConsent,
  setAiModePreference,
  setCloudSyncConsentPreference,
  setLastSyncAt,
} from '@services/storage/kvPreferences';
import {
  clearCredentials,
  getCredentials,
  setCredentials,
} from '@services/storage/secureCredentials';
import {
  createAiOutboxDispatcher,
  createOutboxProcessor,
  getActiveOutboxProcessor,
} from '@services/sync/outboxProcessor';
import { useLazyCheckHealthQuery } from '@store/api/aurxApi';
import { useAppDispatch, useAppSelector } from '@store/index';
import {
  setAiMode,
  setCloudSyncConsent,
  setConnectionStatus,
  setScopeConfig,
} from '@store/slices/authSlice';
import {
  recordSyncError,
  recordSyncSuccess,
  setDeadLetterCount,
  setPendingCount,
  setSyncing,
} from '@store/slices/syncSlice';

const INITIAL_OUTBOX_COUNTS: OutboxCounts = {
  pending: 0,
  inFlight: 0,
  failed: 0,
  deadLetter: 0,
  completed: 0,
  actionableCount: 0,
};

function formatApiError(err: unknown): string {
  if (typeof err === 'object' && err !== null) {
    if ('error' in err && typeof err.error === 'string') {
      return err.error;
    }
    if ('status' in err) {
      const status = (err as { status: unknown }).status;
      return `Request failed (${String(status)})`;
    }
  }
  if (err instanceof Error) {
    return err.message;
  }
  return 'Health check failed';
}

export function SettingsAuthScreen({
  navigation,
}: RootStackScreenProps<'SettingsAuth'>): React.JSX.Element {
  const { colors, radii, spacing, touchTarget, typography } = useTheme();
  const insets = useSafeAreaInsets();
  const db = useSQLiteContext();
  const dispatch = useAppDispatch();

  const authState = useAppSelector((state) => state.auth);
  const syncState = useAppSelector((state) => state.sync);

  const [baseUrlInput, setBaseUrlInput] = useState(authState.baseUrl ?? '');
  const [authTokenInput, setAuthTokenInput] = useState('');
  const [hasStoredToken, setHasStoredToken] = useState(false);
  const [orgIdInput, setOrgIdInput] = useState(authState.orgId ?? '');
  const [projectIdInput, setProjectIdInput] = useState(authState.projectId ?? '');
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [isSavingCreds, setIsSavingCreds] = useState(false);

  const [healthResult, setHealthResult] = useState<HealthStatus | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [triggerCheckHealth, { isFetching: isCheckingHealth }] =
    useLazyCheckHealthQuery();

  const [outboxCounts, setOutboxCounts] = useState<OutboxCounts>(
    INITIAL_OUTBOX_COUNTS,
  );
  const [isFlushingOutbox, setIsFlushingOutbox] = useState(false);
  const [flushSummary, setFlushSummary] = useState<string | null>(null);

  const refreshOutboxCounts = useCallback(async () => {
    const counts = await getOutboxCounts(db);
    setOutboxCounts(counts);
    dispatch(setPendingCount(counts.actionableCount));
    dispatch(setDeadLetterCount(counts.deadLetter));
  }, [db, dispatch]);

  useEffect(() => {
    let isMounted = true;
    async function loadInitial(): Promise<void> {
      const [creds, counts] = await Promise.all([
        getCredentials(),
        getOutboxCounts(db),
      ]);
      if (!isMounted) {
        return;
      }
      setBaseUrlInput(creds.baseUrl ?? '');
      setOrgIdInput(creds.orgId ?? '');
      setProjectIdInput(creds.projectId ?? '');
      setHasStoredToken(Boolean(creds.authToken && creds.authToken.length > 0));
      setOutboxCounts(counts);
    }
    void loadInitial();
    return () => {
      isMounted = false;
    };
  }, [db]);

  const handleSaveCredentials = useCallback(async () => {
    setIsSavingCreds(true);
    setSaveMessage(null);
    try {
      const nextBaseUrl = baseUrlInput.trim() || null;
      const nextOrgId = orgIdInput.trim() || null;
      const nextProjectId = projectIdInput.trim() || null;
      const nextToken = authTokenInput.trim();

      await setCredentials({
        baseUrl: nextBaseUrl,
        orgId: nextOrgId,
        projectId: nextProjectId,
        ...(nextToken.length > 0 ? { authToken: nextToken } : {}),
      });

      dispatch(
        setScopeConfig({
          baseUrl: nextBaseUrl,
          orgId: nextOrgId,
          projectId: nextProjectId,
        }),
      );

      if (nextToken.length > 0) {
        setHasStoredToken(true);
        setAuthTokenInput('');
      }
      setSaveMessage('Credentials saved to SecureStore.');
    } catch (error) {
      setSaveMessage(
        error instanceof Error ? error.message : 'Failed to save credentials.',
      );
    } finally {
      setIsSavingCreds(false);
    }
  }, [authTokenInput, baseUrlInput, dispatch, orgIdInput, projectIdInput]);

  const handleClearCredentials = useCallback(async () => {
    setIsSavingCreds(true);
    setSaveMessage(null);
    try {
      await clearCredentials();
      setBaseUrlInput('');
      setAuthTokenInput('');
      setOrgIdInput('');
      setProjectIdInput('');
      setHasStoredToken(false);
      setHealthResult(null);
      setHealthError(null);
      dispatch(
        setScopeConfig({
          baseUrl: null,
          orgId: null,
          projectId: null,
        }),
      );
      dispatch(setConnectionStatus({ status: 'disconnected', error: null }));
      setSaveMessage('Credentials cleared.');
    } finally {
      setIsSavingCreds(false);
    }
  }, [dispatch]);

  const handleToggleMockMode = useCallback(
    (useMockMode: boolean) => {
      const nextMode = useMockMode ? 'mock' : 'aurx';
      setAiModePreference(nextMode);
      dispatch(setAiMode(nextMode));
      setHealthError(null);
    },
    [dispatch],
  );

  const handleToggleCloudConsent = useCallback(
    (enabled: boolean) => {
      setCloudSyncConsentPreference(enabled);
      dispatch(setCloudSyncConsent(enabled));
    },
    [dispatch],
  );

  const handleCheckHealth = useCallback(async () => {
    setHealthError(null);
    setHealthResult(null);
    dispatch(setConnectionStatus({ status: 'checking', error: null }));

    try {
      const nextBaseUrl = baseUrlInput.trim() || null;
      const nextOrgId = orgIdInput.trim() || null;
      const nextProjectId = projectIdInput.trim() || null;
      const nextToken = authTokenInput.trim();

      await setCredentials({
        baseUrl: nextBaseUrl,
        orgId: nextOrgId,
        projectId: nextProjectId,
        ...(nextToken.length > 0 ? { authToken: nextToken } : {}),
      });
      dispatch(
        setScopeConfig({
          baseUrl: nextBaseUrl,
          orgId: nextOrgId,
          projectId: nextProjectId,
        }),
      );
      if (nextToken.length > 0) {
        setHasStoredToken(true);
        setAuthTokenInput('');
      }

      const result = await triggerCheckHealth().unwrap();
      setHealthResult(result);
      dispatch(
        setConnectionStatus({
          status: result.ok ? 'connected' : 'error',
          error: result.ok ? null : 'Server reported unhealthy status.',
        }),
      );
    } catch (error) {
      const message = formatApiError(error);
      setHealthError(message);
      dispatch(setConnectionStatus({ status: 'error', error: message }));
    }
  }, [
    authTokenInput,
    baseUrlInput,
    dispatch,
    orgIdInput,
    projectIdInput,
    triggerCheckHealth,
  ]);

  const handleFlushOutbox = useCallback(async () => {
    setIsFlushingOutbox(true);
    setFlushSummary(null);
    try {
      const activeProcessor = getActiveOutboxProcessor();
      const processor =
        activeProcessor ??
        createOutboxProcessor({
          db,
          dispatchOperation: createAiOutboxDispatcher({
            db,
            getAiService: async () => {
              const creds = await getCredentials();
              return createAiService({
                mode: getAiMode(),
                baseUrl: creds.baseUrl,
                authToken: creds.authToken,
                orgId: creds.orgId,
                projectId: creds.projectId,
                db,
              });
            },
            getCloudSyncConsent: () => getCloudSyncConsent(),
          }),
          onSyncStart: () => dispatch(setSyncing(true)),
          onCountsChanged: (counts) => {
            dispatch(setPendingCount(counts.actionableCount));
            dispatch(setDeadLetterCount(counts.deadLetter));
          },
          onSyncSuccess: (timestampMs) => {
            setLastSyncAt(timestampMs);
            dispatch(recordSyncSuccess(timestampMs));
          },
          onSyncError: (errorMessage) => {
            dispatch(recordSyncError(errorMessage));
          },
        });

      const result = await processor.flush();
      setOutboxCounts(result.counts);
      dispatch(setPendingCount(result.counts.actionableCount));
      dispatch(setDeadLetterCount(result.counts.deadLetter));

      if (result.skipped) {
        setFlushSummary('Sync already in progress.');
      } else {
        setFlushSummary(
          `Processed ${result.processed}: ${result.succeeded} succeeded, ${result.failed} failed.`,
        );
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Outbox flush failed.';
      setFlushSummary(message);
      await refreshOutboxCounts();
    } finally {
      setIsFlushingOutbox(false);
    }
  }, [db, dispatch, refreshOutboxCounts]);

  const isMockMode = authState.mode === 'mock';

  const inputStyle = [
    styles.input,
    typography.body,
    {
      backgroundColor: colors.bg.elevated,
      borderColor: colors.border.hairline,
      borderRadius: radii.md,
      color: colors.text.primary,
      minHeight: touchTarget.min,
      paddingHorizontal: spacing.md,
    },
  ];

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: colors.bg.canvas }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        testID="settings-auth-screen"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingTop: insets.top + spacing.lg,
          paddingBottom: insets.bottom + spacing['2xl'],
          paddingHorizontal: spacing.lg,
          gap: spacing.lg,
        }}
      >
        <View style={styles.header}>
          <Text
            allowFontScaling
            accessibilityRole="header"
            style={[typography.title, { color: colors.text.primary }]}
          >
            Settings & Connection
          </Text>
          <Button
            testID="settings-done-btn"
            label="Done"
            variant="ghost"
            onPress={() => navigation.goBack()}
          />
        </View>

        <Card>
          <Text
            allowFontScaling
            style={[typography.body, styles.sectionTitle, { color: colors.text.primary }]}
          >
            AI Mode & Privacy
          </Text>

          <View style={[styles.switchRow, { marginTop: spacing.md }]}>
            <View style={styles.switchTextCol}>
              <Text
                allowFontScaling
                style={[typography.body, { color: colors.text.primary }]}
              >
                Offline Mock Mode
              </Text>
              <Text
                allowFontScaling
                style={[typography.caption, { color: colors.text.secondary }]}
              >
                {isMockMode
                  ? 'Using local deterministic MockAiAdapter'
                  : 'Using live aurx.ai REST & SSE adapter'}
              </Text>
            </View>
            <Switch
              testID="settings-mock-mode-switch"
              value={isMockMode}
              onValueChange={handleToggleMockMode}
              accessibilityLabel="Offline Mock Mode"
              accessibilityRole="switch"
              accessibilityState={{ checked: isMockMode }}
              trackColor={{
                false: colors.bg.subtle,
                true: colors.accent.violet,
              }}
              thumbColor="#FFFFFF"
            />
          </View>

          <View style={[styles.switchRow, { marginTop: spacing.md }]}>
            <View style={styles.switchTextCol}>
              <Text
                allowFontScaling
                style={[typography.body, { color: colors.text.primary }]}
              >
                Cloud Sync Consent
              </Text>
              <Text
                allowFontScaling
                style={[typography.caption, { color: colors.text.secondary }]}
              >
                Allow redacted captures to upload to aurx.ai
              </Text>
            </View>
            <Switch
              testID="settings-cloud-consent-switch"
              value={authState.cloudSyncConsent}
              onValueChange={handleToggleCloudConsent}
              accessibilityLabel="Cloud Sync Consent"
              accessibilityRole="switch"
              accessibilityState={{ checked: authState.cloudSyncConsent }}
              trackColor={{
                false: colors.bg.subtle,
                true: colors.accent.violet,
              }}
              thumbColor="#FFFFFF"
            />
          </View>
        </Card>

        <Card>
          <View style={styles.cardHeaderRow}>
            <Text
              allowFontScaling
              style={[typography.body, styles.sectionTitle, { color: colors.text.primary }]}
            >
              aurx.ai Credentials
            </Text>
            <Chip
              label={authState.connectionStatus}
              selected={authState.connectionStatus === 'connected'}
            />
          </View>

          <Text
            allowFontScaling
            style={[
              typography.caption,
              { color: colors.text.secondary, marginTop: spacing.md },
            ]}
          >
            Base URL
          </Text>
          <TextInput
            testID="settings-base-url-input"
            value={baseUrlInput}
            onChangeText={setBaseUrlInput}
            placeholder="https://api.aurx.ai"
            placeholderTextColor={colors.text.muted}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            allowFontScaling
            accessibilityLabel="aurx.ai Base URL"
            style={[...inputStyle, { marginTop: spacing.xs }]}
          />

          <Text
            allowFontScaling
            style={[
              typography.caption,
              { color: colors.text.secondary, marginTop: spacing.md },
            ]}
          >
            Auth Token {hasStoredToken ? '(saved in SecureStore)' : ''}
          </Text>
          <TextInput
            testID="settings-auth-token-input"
            value={authTokenInput}
            onChangeText={setAuthTokenInput}
            placeholder={
              hasStoredToken
                ? '•••••••••••••••• (enter new token to replace)'
                : 'aurx_live_...'
            }
            placeholderTextColor={colors.text.muted}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
            allowFontScaling
            accessibilityLabel="aurx.ai Auth Token"
            style={[...inputStyle, { marginTop: spacing.xs }]}
          />

          <Text
            allowFontScaling
            style={[
              typography.caption,
              { color: colors.text.secondary, marginTop: spacing.md },
            ]}
          >
            Organization ID (optional)
          </Text>
          <TextInput
            testID="settings-org-id-input"
            value={orgIdInput}
            onChangeText={setOrgIdInput}
            placeholder="org_..."
            placeholderTextColor={colors.text.muted}
            autoCapitalize="none"
            autoCorrect={false}
            allowFontScaling
            accessibilityLabel="Organization ID"
            style={[...inputStyle, { marginTop: spacing.xs }]}
          />

          <Text
            allowFontScaling
            style={[
              typography.caption,
              { color: colors.text.secondary, marginTop: spacing.md },
            ]}
          >
            Project ID (optional)
          </Text>
          <TextInput
            testID="settings-project-id-input"
            value={projectIdInput}
            onChangeText={setProjectIdInput}
            placeholder="proj_..."
            placeholderTextColor={colors.text.muted}
            autoCapitalize="none"
            autoCorrect={false}
            allowFontScaling
            accessibilityLabel="Project ID"
            style={[...inputStyle, { marginTop: spacing.xs }]}
          />

          {saveMessage ? (
            <Text
              allowFontScaling
              testID="settings-save-message"
              style={[
                typography.caption,
                { color: colors.accent.violetSoft, marginTop: spacing.sm },
              ]}
            >
              {saveMessage}
            </Text>
          ) : null}

          <View style={[styles.buttonRow, { marginTop: spacing.lg, gap: spacing.sm }]}>
            <Button
              testID="settings-save-credentials-btn"
              label="Save Credentials"
              variant="primary"
              loading={isSavingCreds}
              onPress={handleSaveCredentials}
              style={styles.flexButton}
            />
            <Button
              testID="settings-clear-credentials-btn"
              label="Clear"
              variant="secondary"
              disabled={isSavingCreds}
              onPress={handleClearCredentials}
            />
          </View>

          <Button
            testID="settings-health-check-btn"
            label="Test Health (/api/v1/health)"
            variant="secondary"
            loading={isCheckingHealth}
            onPress={handleCheckHealth}
            style={{ marginTop: spacing.sm }}
          />

          {healthResult ? (
            <View
              testID="settings-health-result"
              style={[
                styles.statusBox,
                {
                  marginTop: spacing.sm,
                  padding: spacing.md,
                  borderRadius: radii.md,
                  backgroundColor: colors.bg.elevated,
                  borderColor: colors.status.success,
                },
              ]}
            >
              <Text
                allowFontScaling
                style={[typography.caption, { color: colors.status.success }]}
              >
                Connected ({healthResult.provider}) — {healthResult.indexedDocs} docs,{' '}
                {healthResult.indexedChunks} chunks
              </Text>
            </View>
          ) : null}

          {healthError ? (
            <View
              testID="settings-health-error"
              style={[
                styles.statusBox,
                {
                  marginTop: spacing.sm,
                  padding: spacing.md,
                  borderRadius: radii.md,
                  backgroundColor: colors.bg.elevated,
                  borderColor: colors.status.error,
                },
              ]}
            >
              <Text
                allowFontScaling
                style={[typography.caption, { color: colors.status.error }]}
              >
                {healthError}
              </Text>
            </View>
          ) : null}
        </Card>

        <Card testID="settings-outbox-inspector">
          <View style={styles.cardHeaderRow}>
            <Text
              allowFontScaling
              style={[typography.body, styles.sectionTitle, { color: colors.text.primary }]}
            >
              Outbox Inspector
            </Text>
            <Chip
              label={syncState.isOnline ? 'Online' : 'Offline'}
              selected={syncState.isOnline}
            />
          </View>

          <View style={[styles.metricsRow, { marginTop: spacing.md, gap: spacing.sm }]}>
            <View
              style={[
                styles.metricBox,
                {
                  backgroundColor: colors.bg.elevated,
                  borderRadius: radii.md,
                  padding: spacing.md,
                },
              ]}
            >
              <Text
                allowFontScaling
                testID="outbox-pending-count"
                style={[typography.title, { color: colors.text.primary }]}
              >
                {outboxCounts.pending}
              </Text>
              <Text
                allowFontScaling
                style={[typography.caption, { color: colors.text.secondary }]}
              >
                Pending
              </Text>
            </View>

            <View
              style={[
                styles.metricBox,
                {
                  backgroundColor: colors.bg.elevated,
                  borderRadius: radii.md,
                  padding: spacing.md,
                },
              ]}
            >
              <Text
                allowFontScaling
                testID="outbox-failed-count"
                style={[typography.title, { color: colors.status.warning }]}
              >
                {outboxCounts.failed}
              </Text>
              <Text
                allowFontScaling
                style={[typography.caption, { color: colors.text.secondary }]}
              >
                Failed
              </Text>
            </View>

            <View
              style={[
                styles.metricBox,
                {
                  backgroundColor: colors.bg.elevated,
                  borderRadius: radii.md,
                  padding: spacing.md,
                },
              ]}
            >
              <Text
                allowFontScaling
                testID="outbox-dead-letter-count"
                style={[typography.title, { color: colors.status.error }]}
              >
                {outboxCounts.deadLetter}
              </Text>
              <Text
                allowFontScaling
                style={[typography.caption, { color: colors.text.secondary }]}
              >
                Dead Letter
              </Text>
            </View>
          </View>

          {flushSummary ? (
            <Text
              allowFontScaling
              testID="outbox-flush-summary"
              style={[
                typography.caption,
                { color: colors.text.secondary, marginTop: spacing.sm },
              ]}
            >
              {flushSummary}
            </Text>
          ) : null}

          <Button
            testID="settings-outbox-flush-btn"
            label="Flush Outbox Now"
            variant="primary"
            loading={isFlushingOutbox || syncState.isSyncing}
            onPress={handleFlushOutbox}
            style={{ marginTop: spacing.md }}
          />
        </Card>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontWeight: '600',
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  switchTextCol: {
    flex: 1,
  },
  input: {
    borderWidth: 1,
  },
  buttonRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  flexButton: {
    flex: 1,
  },
  statusBox: {
    borderWidth: 1,
  },
  metricsRow: {
    flexDirection: 'row',
  },
  metricBox: {
    flex: 1,
    alignItems: 'center',
  },
});

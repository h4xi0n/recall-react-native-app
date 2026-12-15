import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';
import { ThemeProvider } from '@core/theme/ThemeContext';
import { formatMinorCurrency } from '@core/utils/currency';
import { QuickCaptureBar } from '@features/home/components/QuickCaptureBar';
import { ReceiptCard } from '@features/expenses/components/ReceiptCard';
import { HitlApprovalCard } from '@features/chat/components/HitlApprovalCard';
import {
  cancelLocalReminderNotification,
  scheduleLocalReminderNotification,
} from '@features/reminders/hooks/useRemindersAndEvents';
import type { ExpenseRow } from '@db/schema';

function withTheme(node: React.ReactElement): React.JSX.Element {
  return <ThemeProvider>{node}</ThemeProvider>;
}

describe('expenses, reminders & feature UI components', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('formats minor currency units accurately without float drift', () => {
    expect(formatMinorCurrency(1254, 'USD')).toBe('$12.54');
    expect(formatMinorCurrency(49900, 'INR')).toBe('₹499.00');
    expect(formatMinorCurrency(1500, 'JPY')).toBe('¥1,500');
  });

  it('schedules and cancels local reminder notifications', async () => {
    const dueAt = Date.now() + 3600_000;
    const outcome = await scheduleLocalReminderNotification(
      'rem-1',
      'Submit invoice',
      dueAt,
    );
    expect(outcome).toEqual({
      status: 'scheduled',
      notificationId: 'notif-mock-1',
    });

    await cancelLocalReminderNotification('notif-mock-1');
    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith(
      'notif-mock-1',
    );
  });

  it('renders QuickCaptureBar and fires mode callbacks', async () => {
    const onCapture = jest.fn();
    const { getByTestId } = await render(
      withTheme(<QuickCaptureBar onCapture={onCapture} />),
    );

    await fireEvent.press(getByTestId('quick-capture-camera'));
    expect(onCapture).toHaveBeenCalledWith('camera');
  });

  it('renders ReceiptCard with Needs Review badge for low-confidence unverified expenses', async () => {
    const expense: ExpenseRow = {
      id: 'exp-1',
      memoryId: 'mem-1',
      captureId: null,
      merchant: 'Corner Cafe',
      amountMinor: 1254,
      currency: 'USD',
      taxMinor: 104,
      category: 'food',
      paymentMethod: 'VISA ****4242',
      transactionAt: Date.UTC(2026, 11, 14),
      confidence: 0.62,
      isVerified: 0,
      createdAt: Date.UTC(2026, 11, 14),
      updatedAt: Date.UTC(2026, 11, 14),
    };

    const onPress = jest.fn();
    const { getByText, getByTestId } = await render(
      withTheme(
        <ReceiptCard expense={expense} isSelected={false} onPress={onPress} />,
      ),
    );

    expect(getByText('Corner Cafe')).toBeTruthy();
    expect(getByText('$12.54')).toBeTruthy();
    expect(getByText('Needs Review')).toBeTruthy();

    await fireEvent.press(getByTestId('receipt-card-exp-1'));
    expect(onPress).toHaveBeenCalledWith('exp-1');
  });

  it('renders HitlApprovalCard and passes edited field values on approve', async () => {
    const onApprove = jest.fn();
    const onDismiss = jest.fn();

    const { getByTestId } = await render(
      withTheme(
        <HitlApprovalCard
          card={{
            approval_id: 'app-1',
            action_type: 'verify_expense',
            title: 'Verify Low-Confidence Expense',
            summary: 'Confirm merchant and amount',
            risk_level: 'low',
            target_entity_id: 'exp-1',
            payload_preview: {
              label: 'Expense',
              fields: [{ key: 'merchant', value: 'Corner Cafe' }],
            },
            requires_explicit_confirm: true,
          }}
          status="pending"
          onApprove={onApprove}
          onDismiss={onDismiss}
        />,
      ),
    );

    await fireEvent.changeText(getByTestId('hitl-field-app-1-merchant'), 'Blue Bottle');
    await fireEvent.press(getByTestId('hitl-approve-app-1'));
    expect(onApprove).toHaveBeenCalledWith('app-1', { merchant: 'Blue Bottle' });
  });
});

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Calendar } from 'lucide-react-native';
import { useTheme } from '@core/theme/ThemeContext';
import { Card } from '@core/ui';
import { formatDateTime } from '@core/utils/date';
import type { EventRow } from '@db/schema';

export interface EventTimelineListProps {
  readonly events: readonly EventRow[];
  readonly onPressEvent: (memoryId: string) => void;
}

export function EventTimelineList({
  events,
  onPressEvent,
}: EventTimelineListProps): React.JSX.Element | null {
  const { colors, spacing, typography } = useTheme();

  if (events.length === 0) {
    return null;
  }

  return (
    <View testID="event-timeline-list" style={{ marginTop: spacing.lg }}>
      <View style={[styles.headerRow, { marginBottom: spacing.sm }]}>
        <Calendar size={16} color={colors.accent.violetSoft} />
        <Text
          allowFontScaling
          accessibilityRole="header"
          style={[typography.title, { color: colors.text.primary, marginLeft: spacing.xs }]}
        >
          Upcoming Events
        </Text>
      </View>

      <View style={{ gap: spacing.sm }}>
        {events.map((event) => (
          <Card
            key={event.id}
            elevated
            onPress={() => onPressEvent(event.memoryId)}
            testID={`event-card-${event.id}`}
          >
            <Text
              allowFontScaling
              style={[typography.body, { color: colors.text.primary }]}
            >
              {event.title}
            </Text>
            <Text
              allowFontScaling
              style={[
                typography.caption,
                typography.tabularNums,
                { color: colors.text.secondary, marginTop: 2 },
              ]}
            >
              {event.isAllDay === 1 ? 'All day · ' : ''}
              {formatDateTime(event.startAt)}
              {event.location ? ` · ${event.location}` : ''}
            </Text>
          </Card>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
});

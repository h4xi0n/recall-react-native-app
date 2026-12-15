import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Calendar, MapPin, Users } from 'lucide-react-native';
import { useTheme } from '@core/theme/ThemeContext';
import { Card } from '@core/ui';
import { formatDateTime, formatShortDate } from '@core/utils/date';
import type { EventRow } from '@db/schema';

export interface EventTimelineListProps {
  readonly events: readonly EventRow[];
  readonly onPressEvent: (memoryId: string) => void;
  readonly testID?: string;
}

function parseAttendeesCount(attendeesJson: string): number {
  try {
    const parsed: unknown = JSON.parse(attendeesJson);
    return Array.isArray(parsed) ? parsed.length : 0;
  } catch {
    return 0;
  }
}

export const EventTimelineList = React.memo(function EventTimelineList({
  events,
  onPressEvent,
  testID = 'event-timeline-list',
}: EventTimelineListProps): React.JSX.Element | null {
  const { colors, spacing, typography } = useTheme();

  if (events.length === 0) {
    return null;
  }

  return (
    <View testID={testID} style={{ marginTop: spacing.lg }}>
      <View style={[styles.sectionHeader, { marginBottom: spacing.sm }]}>
        <Calendar size={14} color={colors.accent.blueSoft} />
        <Text
          allowFontScaling
          style={[
            typography.micro,
            { color: colors.text.secondary, marginLeft: spacing.xs },
          ]}
        >
          UPCOMING EVENTS ({events.length})
        </Text>
      </View>

      {events.map((event) => {
        const attendeesCount = parseAttendeesCount(event.attendeesJson);
        const timeLabel =
          event.isAllDay === 1
            ? `${formatShortDate(event.startAt)} · All day`
            : formatDateTime(event.startAt);

        return (
          <Card
            key={event.id}
            onPress={() => onPressEvent(event.memoryId)}
            testID={`event-card-${event.id}`}
            accessibilityLabel={`Event: ${event.title}, ${timeLabel}`}
            style={{ marginBottom: spacing.sm }}
          >
            <View style={styles.eventRow}>
              <View
                style={[
                  styles.accentBar,
                  { backgroundColor: colors.accent.blue, marginRight: spacing.md },
                ]}
              />
              <View style={styles.eventBody}>
                <Text
                  allowFontScaling
                  numberOfLines={1}
                  style={[typography.title, { color: colors.text.primary }]}
                >
                  {event.title}
                </Text>
                <Text
                  allowFontScaling
                  style={[
                    typography.caption,
                    typography.tabularNums,
                    { color: colors.accent.blueSoft, marginTop: spacing.xs },
                  ]}
                >
                  {timeLabel}
                </Text>

                <View style={[styles.metaRow, { marginTop: spacing.xs }]}>
                  {event.location ? (
                    <View style={[styles.metaItem, { marginRight: spacing.md }]}>
                      <MapPin size={12} color={colors.text.muted} />
                      <Text
                        allowFontScaling
                        numberOfLines={1}
                        style={[
                          typography.caption,
                          { color: colors.text.secondary, marginLeft: spacing.xs },
                        ]}
                      >
                        {event.location}
                      </Text>
                    </View>
                  ) : null}
                  {attendeesCount > 0 ? (
                    <View style={styles.metaItem}>
                      <Users size={12} color={colors.text.muted} />
                      <Text
                        allowFontScaling
                        style={[
                          typography.caption,
                          typography.tabularNums,
                          { color: colors.text.secondary, marginLeft: spacing.xs },
                        ]}
                      >
                        {attendeesCount}
                      </Text>
                    </View>
                  ) : null}
                </View>
              </View>
            </View>
          </Card>
        );
      })}
    </View>
  );
});

const styles = StyleSheet.create({
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  eventRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  accentBar: {
    width: 3,
    borderRadius: 2,
  },
  eventBody: {
    flex: 1,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
});

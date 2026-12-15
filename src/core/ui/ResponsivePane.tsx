import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useResponsiveLayout } from '@core/hooks/useResponsiveLayout';
import { useTheme } from '@core/theme/ThemeContext';

export interface ResponsivePaneProps {
  readonly master: React.ReactNode;
  readonly detail?: React.ReactNode;
  readonly masterRatio?: number;
  readonly style?: StyleProp<ViewStyle>;
  readonly testID?: string;
}

export function ResponsivePane({
  master,
  detail,
  masterRatio = 0.42,
  style,
  testID,
}: ResponsivePaneProps): React.JSX.Element {
  const { isExpanded, contentMaxWidth } = useResponsiveLayout();
  const { colors } = useTheme();

  if (isExpanded && detail) {
    return (
      <View testID={testID} style={[styles.expandedContainer, style]}>
        <View
          style={[
            styles.masterPane,
            {
              flex: masterRatio,
              borderRightColor: colors.border.hairline,
            },
          ]}
        >
          {master}
        </View>
        <View style={[styles.detailPane, { flex: 1 - masterRatio }]}>{detail}</View>
      </View>
    );
  }

  return (
    <View testID={testID} style={[styles.singleContainer, style]}>
      <View
        style={[
          styles.singleInner,
          contentMaxWidth ? { maxWidth: contentMaxWidth, alignSelf: 'center', width: '100%' } : null,
        ]}
      >
        {master}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  expandedContainer: {
    flex: 1,
    flexDirection: 'row',
  },
  masterPane: {
    borderRightWidth: 1,
  },
  detailPane: {
    flex: 1,
  },
  singleContainer: {
    flex: 1,
  },
  singleInner: {
    flex: 1,
  },
});

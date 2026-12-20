import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G, Rect } from 'react-native-svg';
import { colors, spacing, typography } from '@/theme/tokens';
import { CategorySpendingItem } from '@/types/finance';
import { formatMoney } from '@/utils/formatCurrency';

interface DonutProps {
  categories: CategorySpendingItem[];
  total: number;
  currency: string;
}

export function CategoryDonutChart({ categories, total, currency }: DonutProps) {
  const size = 148;
  const strokeWidth = 18;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  const topCategories = categories.slice(0, 5);
  let cumulativePct = 0;

  return (
    <View style={styles.donutRow}>
      <View style={styles.svgBox}>
        <Svg width={size} height={size}>
          <G rotation="-90" origin={`${size / 2}, ${size / 2}`}>
            <Circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              stroke={colors.surfaceMuted}
              strokeWidth={strokeWidth}
              fill="transparent"
            />
            {topCategories.map((cat, idx) => {
              const pct = Math.max(0, Math.min(100, cat.percentage)) / 100;
              const strokeLength = pct * circumference;
              const dashOffset = -cumulativePct * circumference;
              cumulativePct += pct;
              return (
                <Circle
                  key={cat.category}
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  stroke={colors.chartPalette[idx % colors.chartPalette.length]}
                  strokeWidth={strokeWidth}
                  strokeDasharray={`${strokeLength} ${circumference}`}
                  strokeDashoffset={dashOffset}
                  strokeLinecap="butt"
                  fill="transparent"
                />
              );
            })}
          </G>
        </Svg>
        <View style={styles.donutCenter}>
          <Text style={styles.donutLabel}>Spent</Text>
          <Text style={styles.donutTotal} numberOfLines={1}>
            {formatMoney(total, currency, true)}
          </Text>
        </View>
      </View>

      <View style={styles.legend}>
        {topCategories.map((cat, idx) => (
          <View key={cat.category} style={styles.legendItem}>
            <View
              style={[
                styles.dot,
                { backgroundColor: colors.chartPalette[idx % colors.chartPalette.length] },
              ]}
            />
            <Text style={styles.legendName} numberOfLines={1}>
              {cat.category}
            </Text>
            <Text style={styles.legendPct}>{Math.round(cat.percentage)}%</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

interface IncomeExpenseBarProps {
  income: number;
  expenses: number;
  currency: string;
}

export function IncomeExpenseBarChart({ income, expenses, currency }: IncomeExpenseBarProps) {
  const maxVal = Math.max(income, expenses, 1);
  const barMaxWidth = 200;
  const incomeW = Math.max(6, (income / maxVal) * barMaxWidth);
  const expenseW = Math.max(6, (expenses / maxVal) * barMaxWidth);

  return (
    <View style={styles.barWrap}>
      <View style={styles.barRow}>
        <Text style={styles.barLabel}>Income</Text>
        <Svg width={barMaxWidth} height={18}>
          <Rect x={0} y={2} width={barMaxWidth} height={14} rx={7} fill={colors.surfaceMuted} />
          <Rect x={0} y={2} width={incomeW} height={14} rx={7} fill={colors.success} />
        </Svg>
        <Text style={styles.barVal}>{formatMoney(income, currency, true)}</Text>
      </View>

      <View style={styles.barRow}>
        <Text style={styles.barLabel}>Expenses</Text>
        <Svg width={barMaxWidth} height={18}>
          <Rect x={0} y={2} width={barMaxWidth} height={14} rx={7} fill={colors.surfaceMuted} />
          <Rect x={0} y={2} width={expenseW} height={14} rx={7} fill={colors.primary} />
        </Svg>
        <Text style={styles.barVal}>{formatMoney(expenses, currency, true)}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  donutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  svgBox: {
    width: 148,
    height: 148,
    alignItems: 'center',
    justifyContent: 'center',
  },
  donutCenter: {
    position: 'absolute',
    alignItems: 'center',
  },
  donutLabel: {
    ...typography.small,
    color: colors.textSecondary,
  },
  donutTotal: {
    ...typography.h3,
    color: colors.text,
  },
  legend: {
    flex: 1,
    gap: 8,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  legendName: {
    flex: 1,
    ...typography.caption,
    color: colors.text,
  },
  legendPct: {
    ...typography.caption,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  barWrap: {
    gap: 10,
  },
  barRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  barLabel: {
    width: 68,
    ...typography.caption,
    color: colors.textSecondary,
  },
  barVal: {
    flex: 1,
    textAlign: 'right',
    ...typography.caption,
    fontWeight: '700',
    color: colors.text,
  },
});

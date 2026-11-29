import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import {
  Dimensions,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Line, Rect, Text as SvgText } from 'react-native-svg';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { BorderRadius, Palette, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  getActivityStreak,
  getCategoryBreakdown,
  getSourceBreakdown,
  getSummary,
  getTopCompanies,
  getTopEvents,
  getWeeklyCounts,
} from '@/services/analytics.service';
import { apiService } from '@/services/api.service';
import { contactStore } from '@/services/contact.store';

const RANGE_OPTIONS = [8, 12, 26];
const CHART_WIDTH = Math.max(260, Dimensions.get('window').width - 72);
const CHART_HEIGHT = 176;
const CHART_PLOT_TOP = 20;
const CHART_PLOT_BOTTOM = 144;
const CHART_PLOT_HEIGHT = CHART_PLOT_BOTTOM - CHART_PLOT_TOP;

export default function AnalyticsScreen() {
  const router = useRouter();
  const { colors, isDark } = useTheme();

  const [contacts, setContacts] = useState([]);
  const [weeksRange, setWeeksRange] = useState(8);
  const [selectedWeekStart, setSelectedWeekStart] = useState(null);
  const [refreshing, setRefreshing] = useState(false);

  const loadLocalContacts = useCallback(async () => {
    await contactStore.initialize();
    setContacts([...contactStore.getContacts()]);
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadLocalContacts();
    }, [loadLocalContacts])
  );

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await contactStore.initialize();
      if (apiService.isAuthenticated()) {
        await contactStore.syncPendingContacts(true);
      }
      setContacts([...contactStore.getContacts()]);
    } catch {
      // Keep cached contacts cleanly
    } finally {
      setRefreshing(false);
    }
  };

  // Memoize all on-device computations keyed strictly on contacts + selected range
  const summary = useMemo(() => getSummary(contacts), [contacts]);
  const weeklyCounts = useMemo(() => getWeeklyCounts(contacts, weeksRange), [contacts, weeksRange]);
  const categoryBreakdown = useMemo(() => getCategoryBreakdown(contacts), [contacts]);
  const sourceBreakdown = useMemo(() => getSourceBreakdown(contacts), [contacts]);
  const topCompanies = useMemo(() => getTopCompanies(contacts, 5), [contacts]);
  const topEvents = useMemo(() => getTopEvents(contacts, 5), [contacts]);
  const streak = useMemo(() => getActivityStreak(contacts), [contacts]);

  const activeCategories = useMemo(
    () => categoryBreakdown.filter((c) => c.count > 0),
    [categoryBreakdown]
  );

  const selectedWeekBucket = useMemo(() => {
    if (weeklyCounts.length === 0) return null;
    if (selectedWeekStart) {
      const match = weeklyCounts.find((w) => w.weekStart === selectedWeekStart);
      if (match) return match;
    }
    return weeklyCounts[weeklyCounts.length - 1];
  }, [weeklyCounts, selectedWeekStart]);

  const maxWeeklyCount = useMemo(
    () => Math.max(1, ...weeklyCounts.map((w) => w.count)),
    [weeklyCounts]
  );

  const hasEnoughData = summary.totalContacts >= 3;
  const deltaPositive = summary.weekDelta > 0;
  const deltaNegative = summary.weekDelta < 0;

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]} edges={['top', 'left', 'right']}>
      {/* Top Navigation */}
      <View style={[styles.navBar, { borderBottomColor: colors.borderSoft }]}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.navBtn}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <IconSymbol name="chevron.left" size={20} color={colors.textPrimary} />
          <Text style={[styles.backLabel, { color: colors.textPrimary }]}>Back</Text>
        </TouchableOpacity>
        <Text style={[styles.navTitle, { color: colors.textPrimary }]}>Directory Insights</Text>
        <View style={{ width: 54 }} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={Palette.primary}
            colors={[Palette.primary]}
          />
        }
      >
        {/* Header Summary Stat Cards */}
        <View style={styles.statsGrid}>
          <View style={[styles.statCard, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
            <Text style={[styles.statLabel, { color: colors.textMuted }]}>TOTAL CONTACTS</Text>
            <Text style={[styles.statValue, { color: colors.textPrimary }]}>{summary.totalContacts}</Text>
            <Text style={[styles.statMeta, { color: colors.textSecondary }]}>
              {summary.percentWithPhone}% phone · {summary.percentWithEmail}% email
            </Text>
          </View>

          <View style={[styles.statCard, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
            <Text style={[styles.statLabel, { color: colors.textMuted }]}>THIS WEEK</Text>
            <View style={styles.statValueRow}>
              <Text style={[styles.statValue, { color: colors.textPrimary }]}>{summary.addedThisWeek}</Text>
              <View
                style={[
                  styles.deltaPill,
                  {
                    backgroundColor: deltaPositive
                      ? 'rgba(27,135,85,0.14)'
                      : deltaNegative
                      ? 'rgba(220,38,38,0.14)'
                      : colors.surface,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.deltaText,
                    {
                      color: deltaPositive
                        ? Palette.success
                        : deltaNegative
                        ? Palette.error
                        : colors.textSecondary,
                    },
                  ]}
                >
                  {summary.weekDelta > 0
                    ? `+${summary.weekDelta} vs last wk`
                    : summary.weekDelta < 0
                    ? `${summary.weekDelta} vs last wk`
                    : 'Even vs last wk'}
                </Text>
              </View>
            </View>
            <Text style={[styles.statMeta, { color: colors.textSecondary }]}>
              {streak.current}w streak · Best {streak.best}w
            </Text>
          </View>

          <View style={[styles.statCard, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
            <Text style={[styles.statLabel, { color: colors.textMuted }]}>THIS MONTH</Text>
            <Text style={[styles.statValue, { color: colors.textPrimary }]}>{summary.addedThisMonth}</Text>
            <Text style={[styles.statMeta, { color: colors.textSecondary }]}>Added in current month</Text>
          </View>

          <View style={[styles.statCard, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
            <Text style={[styles.statLabel, { color: colors.textMuted }]}>AVG. QUALITY</Text>
            <Text style={[styles.statValue, { color: Palette.primary }]}>{summary.averageQualityScore}%</Text>
            <Text style={[styles.statMeta, { color: colors.textSecondary }]}>
              {summary.lowQualityCount} low-score cards
            </Text>
          </View>
        </View>

        {!hasEnoughData ? (
          <View style={[styles.emptyCard, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
            <View
              style={[
                styles.emptyIconCircle,
                { backgroundColor: colors.surfaceCream, borderColor: colors.borderBeige },
              ]}
            >
              <IconSymbol name="chart.line.uptrend.xyaxis" size={26} color={Palette.primary} />
            </View>
            <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
              Scan a few more cards to see trends
            </Text>
            <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
              Add at least 3 business cards ({summary.totalContacts}/3 saved) to unlock weekly trends,
              category distributions, and company breakdowns — computed 100% locally on your phone.
            </Text>
            <PrimaryButton
              title="Scan Business Card"
              onPress={() => router.push('/(tabs)/scan')}
              style={{ width: '100%' }}
            />
          </View>
        ) : (
          <>
            {/* Scans Per Week SVG Bar Chart */}
            <View style={[styles.sectionCard, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
              <View style={styles.sectionHeaderRow}>
                <View>
                  <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Scans per week</Text>
                  <Text style={[styles.sectionSubtitle, { color: colors.textMuted }]}>
                    On-device local timezone · Mondays
                  </Text>
                </View>

                <View style={[styles.rangeRow, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                  {RANGE_OPTIONS.map((r) => {
                    const active = weeksRange === r;
                    return (
                      <TouchableOpacity
                        key={r}
                        onPress={() => setWeeksRange(r)}
                        style={[styles.rangePill, active && { backgroundColor: Palette.primary }]}
                        accessibilityRole="button"
                        accessibilityLabel={`Show ${r} weeks`}
                      >
                        <Text
                          style={[
                            styles.rangePillText,
                            { color: active ? '#FFFFFF' : colors.textSecondary },
                          ]}
                        >
                          {r}w
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              <View
                style={styles.chartWrapper}
                accessible
                accessibilityLabel={`Scans per week chart covering last ${weeksRange} weeks`}
              >
                <Svg width={CHART_WIDTH} height={CHART_HEIGHT}>
                  {/* Baseline & Midline */}
                  <Line
                    x1={0}
                    y1={CHART_PLOT_BOTTOM}
                    x2={CHART_WIDTH}
                    y2={CHART_PLOT_BOTTOM}
                    stroke={isDark ? '#333333' : '#E5E5E5'}
                    strokeWidth={1}
                  />
                  <Line
                    x1={0}
                    y1={CHART_PLOT_TOP + CHART_PLOT_HEIGHT / 2}
                    x2={CHART_WIDTH}
                    y2={CHART_PLOT_TOP + CHART_PLOT_HEIGHT / 2}
                    stroke={isDark ? '#292929' : '#F3F4F6'}
                    strokeDasharray="4,4"
                    strokeWidth={1}
                  />

                  {weeklyCounts.map((bucket, idx) => {
                    const colWidth = CHART_WIDTH / weeklyCounts.length;
                    const barWidth = Math.max(4, Math.min(26, colWidth * 0.64));
                    const x = idx * colWidth + (colWidth - barWidth) / 2;
                    const barHeight =
                      bucket.count > 0
                        ? Math.max(4, Math.round((bucket.count / maxWeeklyCount) * CHART_PLOT_HEIGHT))
                        : 2;
                    const y = CHART_PLOT_BOTTOM - barHeight;
                    const isSelected = selectedWeekBucket?.weekStart === bucket.weekStart;
                    const fill = bucket.isCurrentWeek
                      ? Palette.primary
                      : isSelected
                      ? Palette.sunshine700
                      : bucket.count === 0
                      ? isDark
                        ? '#2E2E2E'
                        : '#EDEDED'
                      : isDark
                      ? '#E5E5E5'
                      : '#1F1F1F';

                    const labelStride = weeksRange === 26 ? 5 : weeksRange === 12 ? 3 : 2;
                    const showXLabel = idx % labelStride === 0 || idx === weeklyCounts.length - 1;

                    return (
                      <React.Fragment key={bucket.weekStart}>
                        <Rect x={x} y={y} width={barWidth} height={barHeight} rx={3} fill={fill} />
                        {bucket.count > 0 && (weeksRange <= 12 || bucket.isCurrentWeek || isSelected) ? (
                          <SvgText
                            x={x + barWidth / 2}
                            y={Math.max(12, y - 4)}
                            fontSize={10}
                            fontWeight="600"
                            fill={colors.textSecondary}
                            textAnchor="middle"
                          >
                            {bucket.count}
                          </SvgText>
                        ) : null}
                        {showXLabel ? (
                          <SvgText
                            x={x + barWidth / 2}
                            y={CHART_HEIGHT - 6}
                            fontSize={9.5}
                            fill={bucket.isCurrentWeek ? Palette.primary : colors.textMuted}
                            textAnchor="middle"
                          >
                            {bucket.label}
                          </SvgText>
                        ) : null}
                      </React.Fragment>
                    );
                  })}
                </Svg>

                {/* Accessible touch overlay columns matched identically to SVG bar grid */}
                <View style={styles.chartTouchLayer}>
                  {weeklyCounts.map((bucket) => (
                    <TouchableOpacity
                      key={`touch-${bucket.weekStart}`}
                      style={styles.chartTouchColumn}
                      onPress={() => setSelectedWeekStart(bucket.weekStart)}
                      accessibilityRole="button"
                      accessibilityLabel={`Week of ${bucket.label}: ${bucket.count} ${
                        bucket.count === 1 ? 'card' : 'cards'
                      }`}
                    />
                  ))}
                </View>
              </View>

              {selectedWeekBucket ? (
                <View style={[styles.selectedWeekPill, { backgroundColor: colors.surface }]}>
                  <IconSymbol name="calendar" size={14} color={Palette.primary} />
                  <Text style={[styles.selectedWeekText, { color: colors.textPrimary }]}>
                    Week of {selectedWeekBucket.weekStart} to {selectedWeekBucket.weekEnd}:{' '}
                    <Text style={{ fontWeight: '700', color: Palette.primary }}>
                      {selectedWeekBucket.count} {selectedWeekBucket.count === 1 ? 'card' : 'cards'}
                    </Text>
                  </Text>
                </View>
              ) : null}
            </View>

            {/* Top Categories */}
            <View style={[styles.sectionCard, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
              <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Top categories</Text>
              <Text style={[styles.sectionSubtitle, { color: colors.textMuted, marginBottom: 12 }]}>
                Tap a category to view matching contacts
              </Text>

              <View style={styles.barsList}>
                {activeCategories.map((item) => (
                  <TouchableOpacity
                    key={item.category}
                    activeOpacity={0.75}
                    onPress={() =>
                      router.push({
                        pathname: '/(tabs)/contacts',
                        params: { category: item.category === 'Uncategorized' ? 'All' : item.category },
                      })
                    }
                    style={styles.barRow}
                    accessibilityRole="button"
                    accessibilityLabel={`${item.category}: ${item.count} contacts (${item.percent}%)`}
                  >
                    <View style={styles.barRowHeader}>
                      <Text style={[styles.barLabel, { color: colors.textPrimary }]}>{item.category}</Text>
                      <Text style={[styles.barValue, { color: colors.textSecondary }]}>
                        {item.count} ({item.percent}%)
                      </Text>
                    </View>
                    <View style={[styles.progressTrack, { backgroundColor: colors.surface }]}>
                      <View
                        style={[
                          styles.progressFill,
                          { width: `${Math.max(4, item.percent)}%`, backgroundColor: Palette.primary },
                        ]}
                      />
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {/* Sources & Data Quality */}
            <View style={[styles.sectionCard, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
              <Text style={[styles.sectionTitle, { color: colors.textPrimary, marginBottom: 12 }]}>
                Capture Sources
              </Text>
              <View style={styles.sourcesGrid}>
                {sourceBreakdown.items
                  .filter((s) => s.count > 0 || s.source !== 'gallery')
                  .map((item) => (
                    <View
                      key={item.source}
                      style={[styles.sourceChipCard, { backgroundColor: colors.surface, borderColor: colors.borderSoft }]}
                    >
                      <Text style={[styles.sourceCount, { color: colors.textPrimary }]}>{item.count}</Text>
                      <Text style={[styles.sourceLabel, { color: colors.textSecondary }]}>{item.label}</Text>
                      <Text style={[styles.sourcePct, { color: colors.textMuted }]}>{item.percent}%</Text>
                    </View>
                  ))}
              </View>

              <TouchableOpacity
                activeOpacity={0.75}
                onPress={() =>
                  router.push({
                    pathname: '/(tabs)/contacts',
                    params:
                      summary.lowQualityCount > 0
                        ? { sort: 'quality', quality: 'low' }
                        : { sort: 'quality' },
                  })
                }
                style={[styles.qualityRow, { borderTopColor: colors.borderSoft }]}
                accessibilityRole="button"
                accessibilityLabel="Filter contacts by extraction quality"
              >
                <View style={styles.qualityLeft}>
                  <IconSymbol
                    name={summary.lowQualityCount > 0 ? 'exclamationmark.triangle.fill' : 'checkmark.seal.fill'}
                    size={16}
                    color={summary.lowQualityCount > 0 ? Palette.warning : Palette.success}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.qualityTitle, { color: colors.textPrimary }]}>Data quality</Text>
                    <Text style={[styles.qualitySub, { color: colors.textSecondary }]}>
                      {summary.lowQualityCount > 0
                        ? `${summary.lowQualityCount} contact${
                            summary.lowQualityCount === 1 ? '' : 's'
                          } under 60% score — tap to review`
                        : 'All scored cards are at 60% quality or higher'}
                    </Text>
                  </View>
                </View>
                <IconSymbol name="chevron.right" size={14} color={colors.textMuted} />
              </TouchableOpacity>
            </View>

            {/* Top Companies */}
            {topCompanies.length > 0 ? (
              <View style={[styles.sectionCard, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
                <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Top companies</Text>
                <Text style={[styles.sectionSubtitle, { color: colors.textMuted, marginBottom: 8 }]}>
                  Tap any organization to search contacts
                </Text>
                {topCompanies.map((item, idx) => (
                  <TouchableOpacity
                    key={item.normalizedKey}
                    style={[
                      styles.listItemRow,
                      idx < topCompanies.length - 1 && {
                        borderBottomWidth: StyleSheet.hairlineWidth,
                        borderBottomColor: colors.borderSoft,
                      },
                    ]}
                    onPress={() =>
                      router.push({ pathname: '/(tabs)/contacts', params: { q: item.company } })
                    }
                    accessibilityRole="button"
                    accessibilityLabel={`Filter contacts at ${item.company}`}
                  >
                    <Text style={[styles.listItemName, { color: colors.textPrimary }]} numberOfLines={1}>
                      {item.company}
                    </Text>
                    <View style={styles.listItemRight}>
                      <Text style={[styles.listItemCount, { color: Palette.primary }]}>{item.count}</Text>
                      <IconSymbol name="chevron.right" size={13} color={colors.textMuted} />
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}

            {/* Top Events (only shown when metAt data exists) */}
            {topEvents.length > 0 ? (
              <View style={[styles.sectionCard, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
                <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Top events</Text>
                <Text style={[styles.sectionSubtitle, { color: colors.textMuted, marginBottom: 8 }]}>
                  Based on &quot;Met at&quot; notes · Tap to filter contacts
                </Text>
                {topEvents.map((item, idx) => (
                  <TouchableOpacity
                    key={item.normalizedKey}
                    style={[
                      styles.listItemRow,
                      idx < topEvents.length - 1 && {
                        borderBottomWidth: StyleSheet.hairlineWidth,
                        borderBottomColor: colors.borderSoft,
                      },
                    ]}
                    onPress={() =>
                      router.push({ pathname: '/(tabs)/contacts', params: { q: item.event } })
                    }
                    accessibilityRole="button"
                    accessibilityLabel={`Filter contacts from ${item.event}`}
                  >
                    <Text style={[styles.listItemName, { color: colors.textPrimary }]} numberOfLines={1}>
                      {item.event}
                    </Text>
                    <View style={styles.listItemRight}>
                      <Text style={[styles.listItemCount, { color: Palette.primary }]}>{item.count}</Text>
                      <IconSymbol name="chevron.right" size={13} color={colors.textMuted} />
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}
          </>
        )}

        <Text style={[styles.privacyFooter, { color: colors.textMuted }]}>
          All metrics are computed locally on your device. No tracking SDKs or analytics telemetry leave QuickBiz.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  navBar: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    borderBottomWidth: 1,
  },
  navBtn: { flexDirection: 'row', alignItems: 'center', minWidth: 64 },
  backLabel: { fontFamily: Typography.fontFamily.sans, fontSize: 14, marginLeft: 4, fontWeight: '500' },
  navTitle: { fontFamily: Typography.fontFamily.sans, fontSize: 15, fontWeight: '600' },
  scrollContent: { padding: 16, paddingBottom: 40, gap: 14 },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  statCard: {
    width: '48.4%',
    flexGrow: 1,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    padding: 14,
  },
  statLabel: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.9,
    marginBottom: 6,
  },
  statValueRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  statValue: { fontFamily: Typography.fontFamily.serif, fontSize: 26, fontWeight: '700' },
  statMeta: { fontFamily: Typography.fontFamily.sans, fontSize: 11.5, marginTop: 4 },
  deltaPill: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: BorderRadius.full },
  deltaText: { fontFamily: Typography.fontFamily.sans, fontSize: 10.5, fontWeight: '600' },
  emptyCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    marginTop: 4,
  },
  emptyIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyTitle: { fontFamily: Typography.fontFamily.serif, fontSize: 20, fontWeight: '700', marginBottom: 6, textAlign: 'center' },
  emptySubtitle: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 18,
  },
  sectionCard: {
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    padding: 16,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 14,
  },
  sectionTitle: { fontFamily: Typography.fontFamily.sans, fontSize: 16, fontWeight: '700' },
  sectionSubtitle: { fontFamily: Typography.fontFamily.sans, fontSize: 12, marginTop: 2 },
  rangeRow: { flexDirection: 'row', borderRadius: 8, borderWidth: 1, padding: 2, gap: 2 },
  rangePill: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 6 },
  rangePillText: { fontFamily: Typography.fontFamily.sans, fontSize: 12, fontWeight: '600' },
  chartWrapper: { position: 'relative', alignItems: 'center' },
  chartTouchLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
  },
  chartTouchColumn: { flex: 1, height: '100%' },
  selectedWeekPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    marginTop: 10,
  },
  selectedWeekText: { fontFamily: Typography.fontFamily.sans, fontSize: 12.5 },
  barsList: { gap: 12 },
  barRow: { gap: 5 },
  barRowHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  barLabel: { fontFamily: Typography.fontFamily.sans, fontSize: 13, fontWeight: '600' },
  barValue: { fontFamily: Typography.fontFamily.sans, fontSize: 12 },
  progressTrack: { height: 8, borderRadius: 4, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 4 },
  sourcesGrid: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  sourceChipCard: {
    flex: 1,
    borderRadius: 8,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  sourceCount: { fontFamily: Typography.fontFamily.serif, fontSize: 20, fontWeight: '700' },
  sourceLabel: { fontFamily: Typography.fontFamily.sans, fontSize: 11, fontWeight: '600', marginTop: 2 },
  sourcePct: { fontFamily: Typography.fontFamily.sans, fontSize: 10.5, marginTop: 1 },
  qualityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 12,
    gap: 8,
  },
  qualityLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  qualityTitle: { fontFamily: Typography.fontFamily.sans, fontSize: 13.5, fontWeight: '600' },
  qualitySub: { fontFamily: Typography.fontFamily.sans, fontSize: 12, marginTop: 1 },
  listItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 11,
  },
  listItemName: { fontFamily: Typography.fontFamily.sans, fontSize: 14, fontWeight: '500', flex: 1, marginRight: 8 },
  listItemRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  listItemCount: { fontFamily: Typography.fontFamily.sans, fontSize: 13, fontWeight: '700' },
  privacyFooter: {
    fontFamily: Typography.fontFamily.sans,
    fontSize: 11.5,
    textAlign: 'center',
    lineHeight: 16,
    marginTop: 4,
  },
});

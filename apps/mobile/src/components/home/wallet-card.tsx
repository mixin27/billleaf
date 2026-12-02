import { formatDuration } from "@workspace/contracts"
import { router } from "expo-router"
import * as React from "react"
import { Pressable, ScrollView, StyleSheet, View } from "react-native"

import { Icon, Skeleton, Text } from "@/components/ui"
import { Radius, Space } from "@/constants/theme"
import { useCashbooks } from "@/features/cashbook"
import { useBooksPeriod } from "@/features/dashboard"
import { useTheme } from "@/hooks/use-theme"
import { haptic } from "@/lib/haptics"
import {
  WALLET_PERIOD_LABELS,
  WALLET_PERIOD_SHORT,
  WALLET_PERIODS,
  walletBooks,
  walletPages,
  walletRange,
} from "@/lib/home-wallet"
import { signedAmount } from "@/lib/money-display"
import { useHomeStore } from "@/stores/home-store"

/**
 * Cash on hand for one book or All (the books you count), one currency per
 * page (swipe), with cash in, out and net for the period you pick. "All"
 * skips books you've left out, so money recorded in two books isn't
 * counted twice. Tap the book name to pick a book or choose what All
 * counts; tap the amounts to open the book or Money.
 */
export function WalletCard({
  locale,
  today,
}: {
  locale: string
  today: string | undefined
}) {
  const t = useTheme()
  const books = useCashbooks()
  const picked = useHomeStore((s) => s.walletBook)
  const period = useHomeStore((s) => s.walletPeriod)
  const excluded = useHomeStore((s) => s.walletExcluded)
  const setPeriod = useHomeStore((s) => s.setWalletPeriod)
  const chosen = walletBooks(books.data ?? [], picked, excluded)
  const range = today ? walletRange(period, today) : undefined
  const reports = useBooksPeriod(chosen.books, range)
  const pages = walletPages(chosen.books, reports.byBook)
  const [width, setWidth] = React.useState(0)
  const [page, setPage] = React.useState(0)
  const pastPeriod = period === "last_month"
  const periodWord = WALLET_PERIOD_LABELS[period].toLowerCase()
  const endLabel =
    pastPeriod && range
      ? `Balance on ${new Intl.DateTimeFormat(locale, {
          day: "numeric",
          month: "short",
          timeZone: "UTC",
        }).format(new Date(`${range.to}T00:00:00Z`))}`
      : "Cash on hand"

  const fg = t.onPrimary

  if (!books.data)
    return (
      <View style={[styles.card, { backgroundColor: t.primary }]}>
        <Skeleton width={120} height={12} />
        <Skeleton width={200} height={32} />
      </View>
    )

  if (books.data.length === 0)
    return (
      <Pressable
        accessibilityRole="button"
        onPress={() => router.navigate("/expenses")}
        style={[styles.card, { backgroundColor: t.primary }]}
      >
        <Text variant="label" style={{ color: fg, opacity: 0.85 }}>
          Cash on hand
        </Text>
        <Text variant="title" style={{ color: fg }}>
          Add your first book
        </Text>
        <Text variant="callout" style={{ color: fg, opacity: 0.85 }}>
          Track cash in and out for your shop, home or a project.
        </Text>
      </Pressable>
    )

  const open = () =>
    chosen.single
      ? router.push({
          pathname: "/book/[id]",
          params: { id: chosen.single.id },
        })
      : router.navigate("/expenses")
  const bookLabel = chosen.single?.name ?? "All books"
  const note = chosen.single
    ? null
    : [
        `${chosen.books.length} ${chosen.books.length === 1 ? "book" : "books"}`,
        chosen.left ? `${chosen.left} not counted` : null,
        reports.capped ? "first 10 summed" : null,
      ]
        .filter(Boolean)
        .join(" · ")

  return (
    <View
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={[styles.card, styles.flush, { backgroundColor: t.primary }]}
    >
      <View style={[styles.ring, { borderColor: fg }]} />
      <View style={styles.head}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Showing ${bookLabel}. Pick a book or choose what All counts`}
          onPress={() => router.push("/home-books")}
          hitSlop={8}
          style={({ pressed }) => [
            styles.pill,
            { borderColor: fg },
            pressed && { opacity: 0.7 },
          ]}
        >
          <Text
            variant="label"
            numberOfLines={1}
            style={[styles.shrink, { color: fg }]}
          >
            {bookLabel}
          </Text>
          <Icon name="chevronDown" size={16} color={fg} />
        </Pressable>
      </View>
      {pages.length === 0 ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push("/home-books")}
          style={styles.page}
        >
          <Text variant="title" style={{ color: fg }}>
            No books counted
          </Text>
          <Text variant="callout" style={{ color: fg, opacity: 0.85 }}>
            Choose at least one book to count in All.
          </Text>
        </Pressable>
      ) : (
        <ScrollView
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={(e) =>
            width && setPage(Math.round(e.nativeEvent.contentOffset.x / width))
          }
        >
          {pages.map((p) => {
            const big = pastPeriod ? p.closing : p.balance
            const total =
              big === undefined
                ? "…"
                : signedAmount(big, p.currency, locale, "auto").text
            const money = (
              v: number | undefined,
              dir: "in" | "out" | "auto"
            ) =>
              v === undefined
                ? "…"
                : signedAmount(v, p.currency, locale, dir).text
            const net =
              p.totalIn === undefined || p.totalOut === undefined
                ? undefined
                : p.totalIn - p.totalOut
            return (
              <Pressable
                key={p.currency}
                accessibilityRole="button"
                accessibilityLabel={`${endLabel}, ${total} ${p.currency}${note ? `, ${note}` : ""}. ${WALLET_PERIOD_LABELS[period]}: in ${money(p.totalIn, "in")}, out ${money(p.totalOut, "out")}, net ${money(net, "auto")}. Opens ${chosen.single ? "the book" : "Money"}`}
                onPress={open}
                style={[styles.page, { width: width || undefined }]}
              >
                <View style={styles.line}>
                  <Text
                    variant="label"
                    numberOfLines={2}
                    style={[styles.shrink, { color: fg, opacity: 0.85 }]}
                  >
                    {note ? `${endLabel} · ${note}` : endLabel}
                  </Text>
                  <Text variant="label" style={{ color: fg, opacity: 0.85 }}>
                    {p.currency}
                  </Text>
                </View>
                <Text
                  variant="display"
                  numeric
                  adjustsFontSizeToFit
                  numberOfLines={1}
                  style={{ color: fg }}
                >
                  {total}
                </Text>
                <View style={styles.row}>
                  {(
                    [
                      [`In ${periodWord}`, money(p.totalIn, "in")],
                      [`Out ${periodWord}`, money(p.totalOut, "out")],
                      ["Net", money(net, "auto")],
                    ] as const
                  ).map(([label, value]) => (
                    <View key={label} style={styles.stat}>
                      <Text
                        variant="caption"
                        numberOfLines={1}
                        style={{ color: fg, opacity: 0.85 }}
                      >
                        {label}
                      </Text>
                      <Text
                        variant="bodyStrong"
                        numeric
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.6}
                        style={{ color: fg }}
                      >
                        {value}
                      </Text>
                    </View>
                  ))}
                </View>
              </Pressable>
            )
          })}
        </ScrollView>
      )}
      {pages.length > 1 ? (
        <View style={styles.dots}>
          {pages.map((p, i) => (
            <View
              key={p.currency}
              style={[
                styles.dot,
                {
                  backgroundColor: fg,
                  opacity: i === page ? 1 : 0.4,
                  width: i === page ? 16 : 6,
                },
              ]}
            />
          ))}
        </View>
      ) : null}
      <View style={styles.periods} accessibilityRole="radiogroup">
        {WALLET_PERIODS.map((p) => {
          const on = p === period
          return (
            <Pressable
              key={p}
              accessibilityRole="radio"
              accessibilityLabel={WALLET_PERIOD_LABELS[p]}
              accessibilityState={{ selected: on }}
              onPress={() => {
                haptic.selection()
                setPeriod(p)
              }}
              hitSlop={4}
              style={({ pressed }) => [
                styles.period,
                { backgroundColor: on ? fg : "transparent", borderColor: fg },
                pressed && { opacity: 0.7 },
              ]}
            >
              <Text
                variant="caption"
                numberOfLines={1}
                style={{ color: on ? t.primary : fg, fontWeight: "600" }}
              >
                {WALLET_PERIOD_SHORT[p]}
              </Text>
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}

/** For a role without cashbooks: tracked time this week in the same place. */
export function TimeWalletCard({
  total,
  billable,
  todaySeconds,
}: {
  total: number | undefined
  billable: number | undefined
  todaySeconds: number | undefined
}) {
  const t = useTheme()
  const fg = t.onPrimary
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Tracked this week ${formatDuration(total ?? 0)}. Opens Time`}
      onPress={() => router.navigate("/time")}
      style={[styles.card, { backgroundColor: t.primary }]}
    >
      <View style={[styles.ring, { borderColor: fg }]} />
      <View style={styles.line}>
        <Text variant="label" style={{ color: fg, opacity: 0.85 }}>
          Tracked this week
        </Text>
        <Text variant="label" style={{ color: fg, opacity: 0.85 }}>
          Mon–Sun
        </Text>
      </View>
      <Text
        variant="display"
        numeric
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.5}
        style={{ color: fg }}
      >
        {total === undefined ? "…" : formatDuration(total)}
      </Text>
      <View style={styles.row}>
        <View>
          <Text variant="caption" style={{ color: fg, opacity: 0.85 }}>
            Billable
          </Text>
          <Text
            variant="bodyStrong"
            numeric
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.6}
            style={{ color: fg }}
          >
            {billable === undefined ? "…" : formatDuration(billable)}
          </Text>
        </View>
        <View>
          <Text variant="caption" style={{ color: fg, opacity: 0.85 }}>
            Today
          </Text>
          <Text
            variant="bodyStrong"
            numeric
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.6}
            style={{ color: fg }}
          >
            {todaySeconds === undefined ? "…" : formatDuration(todaySeconds)}
          </Text>
        </View>
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radius.xl + 4,
    padding: Space[5],
    gap: Space[1],
    overflow: "hidden",
  },
  flush: { padding: 0, paddingBottom: Space[4] },
  head: { paddingHorizontal: Space[5], paddingTop: Space[4] },
  pill: {
    alignSelf: "flex-start",
    maxWidth: "80%",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderWidth: 1,
    borderRadius: Radius.full,
    paddingHorizontal: Space[3],
    paddingVertical: 4,
  },
  shrink: { flexShrink: 1 },
  page: {
    padding: Space[5],
    paddingTop: Space[2],
    paddingBottom: Space[1],
    gap: Space[1],
  },
  stat: { flexShrink: 1 },
  periods: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Space[2],
    paddingHorizontal: Space[5],
    paddingTop: Space[3],
  },
  period: {
    flexGrow: 1,
    alignItems: "center",
    borderWidth: 1,
    borderRadius: Radius.full,
    paddingHorizontal: Space[2],
    paddingVertical: 5,
  },
  ring: {
    position: "absolute",
    right: -48,
    top: -48,
    width: 170,
    height: 170,
    borderRadius: 85,
    borderWidth: 24,
    opacity: 0.08,
  },
  line: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: Space[2],
  },
  row: { flexDirection: "row", gap: Space[5], marginTop: Space[2] },
  dots: {
    flexDirection: "row",
    gap: 5,
    paddingHorizontal: Space[5],
    paddingTop: Space[2],
  },
  dot: { height: 6, borderRadius: 3 },
})

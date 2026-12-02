import { formatDuration, formatMoney } from "@workspace/contracts"
import { router, Stack, useLocalSearchParams } from "expo-router"
import * as React from "react"
import { ScrollView, StyleSheet, View } from "react-native"

import { useOnline } from "@/components/nav/offline-banner"
import {
  BottomActionBar,
  Button,
  Card,
  Checkbox,
  Chip,
  DateField,
  EmptyState,
  ErrorState,
  ListGroup,
  ListItem,
  SectionHeader,
  SkeletonRows,
  Text,
  toast,
} from "@/components/ui"
import { Space } from "@/constants/theme"
import { useDashboard } from "@/features/dashboard"
import {
  type InvoiceTimeBody,
  useInvoiceTime,
  useInvoiceTimePreview,
  useProject,
  useProjects,
} from "@/features/projects"
import { useWorkspaceProfile } from "@/features/workspaces"
import { useTheme } from "@/hooks/use-theme"
import { errorMessage } from "@/lib/api-error"
import { durationRange, nowIn } from "@/lib/cashbook"

type Period = "all" | "this_month" | "last_month" | "custom"
const PERIODS: { value: Period; label: string }[] = [
  { value: "all", label: "All unbilled" },
  { value: "this_month", label: "This month" },
  { value: "last_month", label: "Last month" },
  { value: "custom", label: "Dates" },
]

/**
 * Invoice tracked time: pick an hourly project (or come from one), a
 * period, and the entries to bill. The lines and total are what the
 * server will create (a preview), and Create draft opens the new invoice
 * to check and issue. Online only, like every invoice (ADR-0020).
 */
export default function InvoiceTimeScreen() {
  const { projectId, clientId } = useLocalSearchParams<{
    projectId?: string
    clientId?: string
  }>()
  return projectId ? (
    <InvoiceProjectTime projectId={projectId} />
  ) : (
    <PickProject clientId={clientId} />
  )
}

/** Hourly projects with a client (this client's, from a client screen). */
function PickProject({ clientId }: { clientId?: string }) {
  const t = useTheme()
  const projects = useProjects({ clientId, status: "active" })
  const items = (projects.data?.items ?? []).filter(
    (p) => p.billing === "hourly" && p.clientId
  )
  return (
    <View style={[styles.flex, { backgroundColor: t.canvas }]}>
      <Stack.Screen options={{ title: "Invoice time" }} />
      <ScrollView
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic"
      >
        {projects.error && !projects.data ? (
          <ErrorState
            error={projects.error}
            onRetry={() => void projects.refetch()}
          />
        ) : !projects.data ? (
          <SkeletonRows rows={4} />
        ) : !items.length ? (
          <EmptyState
            icon="invoice"
            title="No hourly projects"
            body="Time is invoiced from a project billed by the hour, with a client. Set one up on the web."
          />
        ) : (
          <>
            <SectionHeader title="Which project?" />
            <ListGroup>
              {items.map((p) => (
                <ListItem
                  key={p.id}
                  title={p.name}
                  subtitle={p.clientName ?? undefined}
                  chevron
                  onPress={() =>
                    router.setParams({ projectId: p.id, clientId: undefined })
                  }
                />
              ))}
            </ListGroup>
          </>
        )}
      </ScrollView>
    </View>
  )
}

function InvoiceProjectTime({ projectId }: { projectId: string }) {
  const t = useTheme()
  const online = useOnline()
  const profile = useWorkspaceProfile()
  const dashboard = useDashboard()
  const locale =
    profile.data?.locale ?? Intl.DateTimeFormat().resolvedOptions().locale
  const today = dashboard.data?.today ?? nowIn(profile.data?.timezone).date
  const project = useProject(projectId)
  const [period, setPeriod] = React.useState<Period>("all")
  const [custom, setCustom] = React.useState<{
    from: string | null
    to: string | null
  }>({ from: null, to: null })
  // null = every entry in the range.
  const [picked, setPicked] = React.useState<string[] | null>(null)

  const range =
    period === "all"
      ? {}
      : period === "custom"
        ? {
            from: custom.from ?? undefined,
            to: custom.to ?? undefined,
          }
        : durationRange(period, today)
  const badRange = Boolean(range.from && range.to && range.from > range.to)

  // Wait a moment after a tap before asking again.
  const body: InvoiceTimeBody | null = badRange
    ? null
    : { projectId, ...range, ...(picked ? { entryIds: picked } : {}) }
  const [debounced, setDebounced] = React.useState(body)
  const bodyKey = JSON.stringify(body)
  React.useEffect(() => {
    const id = setTimeout(() => setDebounced(JSON.parse(bodyKey)), 250)
    return () => clearTimeout(id)
  }, [bodyKey])
  const preview = useInvoiceTimePreview(debounced)
  const create = useInvoiceTime()
  const v = preview.data
  const settled = bodyKey === JSON.stringify(debounced) && !preview.isFetching

  const money = (amount: number) =>
    formatMoney({ amount, currency: v?.currency ?? "USD" }, locale)
  const entries = v?.entries ?? []
  const chosen = new Set(
    picked ?? entries.filter((e) => e.selected).map((e) => e.id)
  )
  const toggle = (id: string) => {
    const all = entries.map((e) => e.id)
    const next = new Set(picked ?? all)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setPicked(next.size === all.length ? null : all.filter((x) => next.has(x)))
  }
  const choosePeriod = (p: Period) => {
    setPeriod(p)
    setPicked(null)
  }

  const submit = () => {
    if (!body) return
    create.mutate(body, {
      onSuccess: (inv) => {
        toast.success("Draft invoice created")
        router.replace({ pathname: "/invoice/[id]", params: { id: inv.id } })
      },
      onError: (e) => toast.error(errorMessage(e)),
    })
  }

  const p = project.data
  const canCreate =
    online &&
    settled &&
    Boolean(v && v.lines.length && chosen.size) &&
    !create.isPending

  return (
    <View style={[styles.flex, { backgroundColor: t.canvas }]}>
      <Stack.Screen options={{ title: "Invoice time" }} />
      <ScrollView
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic"
      >
        <View>
          <Text variant="headline">{p?.name ?? " "}</Text>
          {p?.clientName ? (
            <Text variant="callout" tone="muted">
              {`To ${p.clientName}`}
            </Text>
          ) : null}
        </View>

        <View style={styles.chips}>
          {PERIODS.map((x) => (
            <Chip
              key={x.value}
              label={x.label}
              selected={period === x.value}
              onPress={() => choosePeriod(x.value)}
            />
          ))}
        </View>
        {period === "custom" ? (
          <View style={styles.dates}>
            <View style={styles.flex}>
              <DateField
                label="From"
                value={custom.from}
                onChange={(from) => {
                  setCustom((c) => ({ ...c, from }))
                  setPicked(null)
                }}
                today={today}
                locale={locale}
                optional
              />
            </View>
            <View style={styles.flex}>
              <DateField
                label="To"
                value={custom.to}
                onChange={(to) => {
                  setCustom((c) => ({ ...c, to }))
                  setPicked(null)
                }}
                today={today}
                locale={locale}
                optional
              />
            </View>
          </View>
        ) : null}
        {badRange ? (
          <Text variant="callout" tone="out" accessibilityRole="alert">
            The start date is after the end date.
          </Text>
        ) : null}

        {preview.error && !v ? (
          <ErrorState
            compact
            error={preview.error}
            onRetry={() => void preview.refetch()}
          />
        ) : !v ? (
          <SkeletonRows rows={4} />
        ) : !entries.length ? (
          <EmptyState
            icon="clock"
            title="No unbilled time"
            body={
              period === "all"
                ? "Everything billable on this project is invoiced."
                : "Nothing billable and unbilled in these dates."
            }
          />
        ) : (
          <>
            <SectionHeader
              title={`${chosen.size} of ${entries.length} entries`}
              action={
                picked
                  ? { label: "Select all", onPress: () => setPicked(null) }
                  : { label: "Clear", onPress: () => setPicked([]) }
              }
            />
            <ListGroup>
              {entries.map((e) => {
                const on = chosen.has(e.id)
                const what = [e.taskTitle, e.description]
                  .filter(Boolean)
                  .join(" · ")
                const when = new Intl.DateTimeFormat(locale, {
                  day: "numeric",
                  month: "short",
                  timeZone: "UTC",
                }).format(new Date(`${e.entryDate}T00:00:00Z`))
                const amount = e.amount === null ? "No rate" : money(e.amount)
                return (
                  <ListItem
                    key={e.id}
                    title={what || "No description"}
                    subtitle={[
                      when,
                      e.memberName,
                      formatDuration(e.billedSeconds),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                    titleLines={2}
                    leading={<Checkbox checked={on} />}
                    trailing={
                      <Text variant="bodyStrong" numeric>
                        {amount}
                      </Text>
                    }
                    selected={on}
                    onPress={() => toggle(e.id)}
                    accessibilityLabel={`${what || "No description"}, ${when}, ${formatDuration(e.billedSeconds)}, ${amount}, ${on ? "included" : "left out"}`}
                  />
                )
              })}
            </ListGroup>

            <Card>
              <Text variant="headline">The invoice</Text>
              {v.lines.length ? (
                v.lines.map((l, i) => (
                  <View key={i} style={styles.line}>
                    <Text variant="callout" style={styles.flex}>
                      {l.description}
                    </Text>
                    <Text variant="callout" tone="muted" numeric>
                      {`${l.quantity} h × ${money(l.unitPrice)}`}
                    </Text>
                  </View>
                ))
              ) : (
                <Text variant="callout" tone="muted">
                  Pick at least one entry.
                </Text>
              )}
              <View style={[styles.totals, { borderColor: t.border }]}>
                <View style={styles.sum}>
                  <Text variant="callout" tone="muted">
                    Subtotal
                  </Text>
                  <Text variant="callout" numeric>
                    {money(v.subtotal)}
                  </Text>
                </View>
                {v.taxTotal ? (
                  <View style={styles.sum}>
                    <Text variant="callout" tone="muted">
                      Tax
                    </Text>
                    <Text variant="callout" numeric>
                      {money(v.taxTotal)}
                    </Text>
                  </View>
                ) : null}
                <View style={styles.sum}>
                  <Text variant="bodyStrong">Total</Text>
                  <Text variant="bodyStrong" numeric>
                    {money(v.total)}
                  </Text>
                </View>
              </View>
              <Text variant="caption" tone="muted">
                Tax uses your default rate. You can change lines on the draft
                before you issue it.
              </Text>
            </Card>
          </>
        )}

        {v?.unapprovedSeconds ? (
          <Text variant="callout" tone="muted">
            {`${formatDuration(v.unapprovedSeconds)} more is waiting for its timesheet to be approved, so it isn't listed.`}
          </Text>
        ) : null}
        {!online ? (
          <Text variant="callout" tone="muted">
            You&apos;re offline. Creating an invoice needs a connection.
          </Text>
        ) : null}
      </ScrollView>
      <BottomActionBar>
        <Button
          title={
            v && chosen.size
              ? `Create draft · ${money(v.total)}`
              : "Create draft"
          }
          loading={create.isPending}
          disabled={!canCreate}
          onPress={submit}
        />
      </BottomActionBar>
    </View>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: Space[4], gap: Space[3], paddingBottom: Space[8] },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: Space[2] },
  dates: { flexDirection: "row", gap: Space[3] },
  line: { flexDirection: "row", gap: Space[3], alignItems: "flex-start" },
  totals: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Space[2],
    gap: Space[1],
  },
  sum: { flexDirection: "row", justifyContent: "space-between" },
})

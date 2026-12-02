import { MERGE_FIELDS, SAMPLE_CONTRACT_TEMPLATE } from "@workspace/contracts"
import { router, Stack, useLocalSearchParams } from "expo-router"
import * as React from "react"
import { ScrollView, StyleSheet, View } from "react-native"

import { ContractText } from "@/components/contract-text"
import { useOnline } from "@/components/nav/offline-banner"
import {
  BottomActionBar,
  Button,
  Card,
  Chip,
  confirm,
  DateField,
  ErrorState,
  IconTile,
  KeyboardAvoid,
  ListGroup,
  ListItem,
  SegmentedControl,
  SkeletonRows,
  Text,
  TextField,
  toast,
} from "@/components/ui"
import { Space } from "@/constants/theme"
import { useClient } from "@/features/clients"
import {
  useContract,
  useContractTemplates,
  useCreateContract,
  useUpdateContract,
} from "@/features/contracts"
import { useDashboard } from "@/features/dashboard"
import { useCan } from "@/features/me"
import { useProjects } from "@/features/projects"
import { useQuotes } from "@/features/quotes"
import { useWorkspaceProfile } from "@/features/workspaces"
import { useDiscardGuard } from "@/hooks/use-discard-guard"
import { useTheme } from "@/hooks/use-theme"
import { errorMessage } from "@/lib/api"
import { MAX_CONTENT_WIDTH } from "@/lib/breakpoint"
import { contractPayload, insertAt } from "@/lib/contract-payload"
import { useContractDraft } from "@/stores/contract-draft"

/** The short name of a merge field for its chip ("Client name"). */
const fieldChip = (label: string) => label.replace(/\s*\(.*\)$/, "")

/**
 * Write a contract: `?id=` edits a draft, `?clientId=` starts one for a
 * client, and with neither you pick the client first. A new contract
 * starts from a template; the text is plain, with **bold**, ## headings,
 * lists and {{merge.fields}} filled in by the server. Sending stays on
 * the contract's screen, once every field has a value.
 */
export default function ContractEditScreen() {
  const params = useLocalSearchParams<{ id?: string; clientId?: string }>()
  const t = useTheme()
  const can = useCan()
  const online = useOnline()
  const profile = useWorkspaceProfile()
  const today = useDashboard().data?.today ?? ""
  const locale =
    profile.data?.locale ?? Intl.DateTimeFormat().resolvedOptions().locale
  const existing = useContract(params.id ?? "")
  const client = useClient(params.clientId)
  const templates = useContractTemplates(!params.id)
  const draft = useContractDraft((s) => s.draft)
  const start = useContractDraft((s) => s.start)
  const patch = useContractDraft((s) => s.patch)
  const reset = useContractDraft((s) => s.reset)
  const quotes = useQuotes(
    "all",
    draft?.clientId ?? undefined,
    Boolean(draft?.clientId) && can("quote.read")
  )
  const projects = useProjects(
    { clientId: draft?.clientId ?? undefined },
    Boolean(draft?.clientId) && can("project.read")
  )
  const create = useCreateContract()
  const update = useUpdateContract(params.id ?? "")
  const saving = create.isPending || update.isPending
  const { leave } = useDiscardGuard(Boolean(draft?.dirty))
  const [problem, setProblem] = React.useState<string | null>(null)
  const [tab, setTab] = React.useState<"write" | "preview">("write")
  const [template, setTemplate] = React.useState<string | null>(null)
  const selection = React.useRef({ start: 0, end: 0 })
  // Set once after inserting a field, so the caret lands after it; let go
  // at the next selection change so typing moves it as usual.
  const [caret, setCaret] = React.useState<
    { start: number; end: number } | undefined
  >()

  const [started, setStarted] = React.useState(false)
  React.useEffect(() => {
    if (started) return
    if (params.id) {
      const c = existing.data
      if (!c || existing.isPlaceholderData) return
      start({
        id: c.id,
        clientId: c.clientId,
        clientName: c.clientName,
        title: c.title,
        effectiveDate: c.effectiveDate ?? "",
        endDate: c.endDate ?? "",
        quoteId: c.quoteId,
        projectId: c.projectId,
        body: c.body,
      })
    } else {
      if (params.clientId && !client.data && !client.error) return
      const c = client.data
      start({
        id: null,
        clientId: c?.id ?? null,
        clientName: c?.name ?? null,
        title: SAMPLE_CONTRACT_TEMPLATE.name,
        effectiveDate: today,
        endDate: "",
        quoteId: null,
        projectId: null,
        body: SAMPLE_CONTRACT_TEMPLATE.body,
      })
      setTemplate("sample")
      if (!c)
        router.push({ pathname: "/client-pick", params: { for: "contract" } })
    }
    setStarted(true)
  }, [
    started,
    params.id,
    params.clientId,
    existing.data,
    existing.isPlaceholderData,
    client.data,
    client.error,
    today,
    start,
  ])
  React.useEffect(() => reset, [reset])

  const applyTemplate = async (key: string, name: string, body: string) => {
    if (!draft || key === template) return
    // Ask only when the text was written or changed (not just the client).
    const untouched =
      !draft.body.trim() ||
      draft.body === templateBody(template) ||
      draft.body === templateBody(key)
    if (
      !untouched &&
      !(await confirm({
        title: "Replace the text?",
        message: `The text you have now is replaced by ${name === "Blank" ? "a blank page" : `"${name}"`}.`,
        confirmLabel: "Replace",
      }))
    )
      return
    setTemplate(key)
    patch({
      body,
      title:
        !draft.title.trim() || draft.title === templateName(template)
          ? key === "blank"
            ? ""
            : name
          : draft.title,
    })
  }
  const templateBody = (key: string | null) =>
    key === "sample"
      ? SAMPLE_CONTRACT_TEMPLATE.body
      : key === "blank"
        ? ""
        : (templates.data?.find((x) => x.id === key)?.body ?? null)
  const templateName = (key: string | null) =>
    key === "sample"
      ? SAMPLE_CONTRACT_TEMPLATE.name
      : (templates.data?.find((x) => x.id === key)?.name ?? null)

  const insertField = (key: string) => {
    if (!draft) return
    const { text, cursor } = insertAt(
      draft.body,
      selection.current,
      `{{${key}}}`
    )
    selection.current = { start: cursor, end: cursor }
    setCaret({ start: cursor, end: cursor })
    patch({ body: text })
  }

  const save = async () => {
    if (!draft) return
    const p = contractPayload(draft)
    if (!p.ok) {
      setProblem(p.problem)
      return
    }
    setProblem(null)
    try {
      const saved = draft.id
        ? await update.mutateAsync(p.body)
        : await create.mutateAsync({ ...p.body, clientId: p.clientId })
      toast.success("Draft saved")
      leave(() => {
        if (draft.id) router.back()
        else
          router.replace({
            pathname: "/contract/[id]",
            params: { id: saved.id },
          })
      })
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  const loadError = params.id ? existing.error : null
  const locked = params.id && existing.data && existing.data.status !== "draft"
  const quoteItems = quotes.data?.items ?? []
  const projectItems = (projects.data?.items ?? []).filter(
    (p) => p.status !== "archived" || p.id === draft?.projectId
  )

  return (
    <View style={[styles.flex, { backgroundColor: t.canvas }]}>
      <Stack.Screen
        options={{ title: params.id ? "Edit contract" : "New contract" }}
      />
      {loadError ? (
        <View style={styles.pad}>
          <ErrorState
            error={loadError}
            onRetry={() => void existing.refetch()}
          />
        </View>
      ) : locked ? (
        <View style={styles.pad}>
          <Text variant="body">
            This contract has been sent, so its text is final. Void it and write
            a new one to change it.
          </Text>
        </View>
      ) : !draft || !started ? (
        <View style={styles.pad}>
          <SkeletonRows rows={5} />
        </View>
      ) : (
        <KeyboardAvoid>
          <ScrollView
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            contentInsetAdjustmentBehavior="automatic"
          >
            <ListGroup>
              <ListItem
                title={draft.clientName ?? "Pick a client"}
                subtitle={
                  draft.id
                    ? "Client (fixed once saved)"
                    : draft.clientId
                      ? "Client"
                      : "Who it's with"
                }
                leading={
                  <IconTile
                    icon="people"
                    tone={draft.clientId ? "primary" : "neutral"}
                    size={32}
                  />
                }
                chevron={!draft.id}
                accessibilityLabel={
                  draft.clientName
                    ? `Client: ${draft.clientName}${draft.id ? "" : ". Change"}`
                    : "Pick a client"
                }
                onPress={
                  draft.id
                    ? undefined
                    : () =>
                        router.push({
                          pathname: "/client-pick",
                          params: { for: "contract" },
                        })
                }
              />
            </ListGroup>

            {!draft.id ? (
              <View style={styles.gapSm}>
                <Text variant="label" tone="muted">
                  Start from
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.chips}
                >
                  {(templates.data ?? []).map((tpl) => (
                    <Chip
                      key={tpl.id}
                      label={tpl.name}
                      selected={template === tpl.id}
                      onPress={() =>
                        void applyTemplate(tpl.id, tpl.name, tpl.body)
                      }
                    />
                  ))}
                  <Chip
                    label="Sample"
                    selected={template === "sample"}
                    onPress={() =>
                      void applyTemplate(
                        "sample",
                        SAMPLE_CONTRACT_TEMPLATE.name,
                        SAMPLE_CONTRACT_TEMPLATE.body
                      )
                    }
                  />
                  <Chip
                    label="Blank"
                    selected={template === "blank"}
                    onPress={() => void applyTemplate("blank", "Blank", "")}
                  />
                </ScrollView>
              </View>
            ) : null}

            <TextField
              label="Title"
              value={draft.title}
              onChangeText={(title) => patch({ title })}
              placeholder="Services agreement"
            />
            <DateField
              label="Start date"
              value={draft.effectiveDate || null}
              onChange={(v) => patch({ effectiveDate: v ?? "" })}
              today={today || new Date().toISOString().slice(0, 10)}
              locale={locale}
              optional
            />
            <DateField
              label="End date (optional)"
              value={draft.endDate || null}
              onChange={(v) => patch({ endDate: v ?? "" })}
              today={today || new Date().toISOString().slice(0, 10)}
              locale={locale}
              optional
            />

            {draft.clientId && quoteItems.length ? (
              <View style={styles.gapSm}>
                <Text variant="label" tone="muted">
                  Quote (optional)
                </Text>
                <View style={styles.wrap}>
                  {quoteItems.map((q) => (
                    <Chip
                      key={q.id}
                      label={
                        q.number ?? `Draft${q.title ? `: ${q.title}` : ""}`
                      }
                      selected={draft.quoteId === q.id}
                      onPress={() =>
                        patch({
                          quoteId: draft.quoteId === q.id ? null : q.id,
                        })
                      }
                    />
                  ))}
                </View>
              </View>
            ) : null}
            {draft.clientId && projectItems.length ? (
              <View style={styles.gapSm}>
                <Text variant="label" tone="muted">
                  Project (optional)
                </Text>
                <View style={styles.wrap}>
                  {projectItems.map((p) => (
                    <Chip
                      key={p.id}
                      label={p.name}
                      selected={draft.projectId === p.id}
                      onPress={() =>
                        patch({
                          projectId: draft.projectId === p.id ? null : p.id,
                        })
                      }
                    />
                  ))}
                </View>
              </View>
            ) : null}

            <View style={styles.gapSm}>
              <SegmentedControl
                options={[
                  { value: "write", label: "Write" },
                  { value: "preview", label: "Preview" },
                ]}
                value={tab}
                onChange={setTab}
              />
              {tab === "write" ? (
                <>
                  <Text variant="caption" tone="muted">
                    Insert a field where the cursor is. The server fills it in
                    from the client, your business and the linked quote.
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    keyboardShouldPersistTaps="always"
                    contentContainerStyle={styles.chips}
                  >
                    {MERGE_FIELDS.map((f) => (
                      <Chip
                        key={f.key}
                        label={fieldChip(f.label)}
                        icon="plus"
                        selected={false}
                        onPress={() => insertField(f.key)}
                      />
                    ))}
                  </ScrollView>
                  <TextField
                    label="Contract text"
                    value={draft.body}
                    onChangeText={(body) => patch({ body })}
                    selection={caret}
                    onSelectionChange={(e) => {
                      selection.current = e.nativeEvent.selection
                      if (
                        caret &&
                        e.nativeEvent.selection.start === caret.start
                      )
                        setCaret(undefined)
                    }}
                    multiline
                    textAlignVertical="top"
                    autoCapitalize="sentences"
                    hint="**bold**, *italic*, ## heading, - list item"
                    style={styles.body}
                  />
                </>
              ) : (
                <Card>
                  {draft.body.trim() ? (
                    <ContractText text={draft.body} />
                  ) : (
                    <Text variant="callout" tone="muted">
                      Nothing written yet.
                    </Text>
                  )}
                  <Text variant="caption" tone="muted">
                    Highlighted fields are filled in when you save.
                  </Text>
                </Card>
              )}
            </View>

            {problem ? (
              <Text variant="callout" tone="out" accessibilityRole="alert">
                {problem}
              </Text>
            ) : null}
            {!online ? (
              <Text variant="callout" tone="muted">
                You're offline. Saving needs a connection; your changes stay
                here until you're back.
              </Text>
            ) : null}
          </ScrollView>
          <BottomActionBar>
            <Button
              title="Save draft"
              loading={saving}
              disabled={!online || saving}
              onPress={() => void save()}
            />
          </BottomActionBar>
        </KeyboardAvoid>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pad: { padding: Space[4] },
  content: {
    padding: Space[4],
    paddingBottom: Space[8],
    gap: Space[4],
    width: "100%",
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: "center",
  },
  gapSm: { gap: Space[2] },
  chips: { gap: Space[2], paddingRight: Space[4] },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: Space[2] },
  body: { minHeight: 320 },
})

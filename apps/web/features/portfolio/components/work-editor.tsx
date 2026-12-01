"use client"

import type { PortfolioWork } from "@workspace/contracts"
import { Button } from "@workspace/ui/components/button"
import { Checkbox } from "@workspace/ui/components/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog"
import { Input } from "@workspace/ui/components/input"
import { Label } from "@workspace/ui/components/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select"
import { Textarea } from "@workspace/ui/components/textarea"
import * as React from "react"
import { toast } from "sonner"

import { Field } from "@/components/form/field"
import { useProjects } from "@/features/projects"
import { errorMessage } from "@/lib/api"

import { useDeleteWork, useReorder, useSaveWork } from "../api/queries"
import { moved, OrderButtons } from "./order-buttons"

/** What a new item starts from: blank, or a project's name and dates. */
type Draft = {
  id?: string
  projectId: string | null
  title: string
  summary: string
  tags: string
  year: string
  clientName: string
  /** The project's client, offered when "show client name" is ticked. */
  suggestedClient: string
  showClient: boolean
}

const blank: Draft = {
  projectId: null,
  title: "",
  summary: "",
  tags: "",
  year: String(new Date().getFullYear()),
  clientName: "",
  suggestedClient: "",
  showClient: false,
}

/** Selected work: a few pieces the business is proud of. */
export function WorkEditor({
  work,
  canManage,
}: {
  work: PortfolioWork[]
  canManage: boolean
}) {
  const [draft, setDraft] = React.useState<Draft | null>(null)
  const [picking, setPicking] = React.useState(false)
  const reorder = useReorder("work")
  const remove = useDeleteWork()

  return (
    <div className="flex flex-col gap-3">
      {work.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          No work yet. Add a few projects you’re proud of.
        </p>
      ) : (
        <ul className="flex flex-col divide-y rounded-lg border text-sm">
          {work.map((w, i) => (
            <li
              key={w.id}
              className="flex flex-wrap items-center gap-x-2 gap-y-1 p-3"
            >
              <span className="min-w-0 flex-1 basis-full sm:basis-0">
                <span className="block truncate font-medium">{w.title}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {[
                    w.year,
                    w.clientName ? `for ${w.clientName}` : null,
                    w.tags.join(", ") || null,
                  ]
                    .filter(Boolean)
                    .join(" · ") || "No details"}
                </span>
              </span>
              {canManage ? (
                <>
                  <OrderButtons
                    index={i}
                    count={work.length}
                    label={w.title}
                    disabled={reorder.isPending}
                    onMove={(from, to) =>
                      reorder.mutate(
                        moved(work, from, to).map((x) => x.id),
                        { onError: (e) => toast.error(errorMessage(e)) }
                      )
                    }
                  />
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      setDraft({
                        id: w.id,
                        projectId: w.projectId,
                        title: w.title,
                        summary: w.summary ?? "",
                        tags: w.tags.join(", "),
                        year: w.year ? String(w.year) : "",
                        clientName: w.clientName ?? "",
                        suggestedClient: w.clientName ?? "",
                        showClient: Boolean(w.clientName),
                      })
                    }
                  >
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={remove.isPending}
                    onClick={() =>
                      remove.mutate(w.id, {
                        onSuccess: () => toast.success("Work removed"),
                        onError: (e) => toast.error(errorMessage(e)),
                      })
                    }
                  >
                    Remove
                  </Button>
                </>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {canManage ? (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={work.length >= 20}
            onClick={() => setDraft(blank)}
          >
            Add work
          </Button>
          <Button
            variant="outline"
            disabled={work.length >= 20}
            onClick={() => setPicking(true)}
          >
            Add from a project
          </Button>
        </div>
      ) : null}
      <ProjectPicker
        open={picking}
        onClose={() => setPicking(false)}
        onPick={(d) => {
          setPicking(false)
          setDraft(d)
        }}
      />
      <WorkDialog
        draft={draft}
        position={work.length}
        onClose={() => setDraft(null)}
      />
    </div>
  )
}

function ProjectPicker({
  open,
  onClose,
  onPick,
}: {
  open: boolean
  onClose: () => void
  onPick: (draft: Draft) => void
}) {
  const projects = useProjects({ pageSize: 100, sort: "createdAt:desc" }, open)
  const items = projects.data?.items ?? []
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add from a project</DialogTitle>
          <DialogDescription>
            Starts with the project’s name, description and year. Nothing else
            from the project is shown, and you can edit it all.
          </DialogDescription>
        </DialogHeader>
        {projects.isPending ? (
          <p className="text-sm text-muted-foreground">Loading projects…</p>
        ) : items.length === 0 ? (
          <p className="text-sm text-muted-foreground">No projects yet.</p>
        ) : (
          <Select
            items={Object.fromEntries(items.map((p) => [p.id, p.name]))}
            value={null}
            onValueChange={(id) => {
              const p = items.find((x) => x.id === id)
              if (!p) return
              onPick({
                ...blank,
                projectId: p.id,
                title: p.name.slice(0, 100),
                summary: (p.description ?? "").slice(0, 500),
                year: (p.dueDate ?? p.startDate ?? p.createdAt).slice(0, 4),
                suggestedClient: p.clientName ?? "",
              })
            }}
          >
            <SelectTrigger className="w-full" aria-label="Project">
              <SelectValue placeholder="Pick a project" />
            </SelectTrigger>
            <SelectContent>
              {items.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </DialogContent>
    </Dialog>
  )
}

function WorkDialog({
  draft,
  position,
  onClose,
}: {
  draft: Draft | null
  position: number
  onClose: () => void
}) {
  const save = useSaveWork()
  const [d, setD] = React.useState<Draft>(blank)
  React.useEffect(() => {
    if (draft) setD(draft)
  }, [draft])
  const set = (patch: Partial<Draft>) => setD((prev) => ({ ...prev, ...patch }))

  const year = d.year.trim() ? Number(d.year) : null
  const yearError =
    year !== null && (!Number.isInteger(year) || year < 1970 || year > 2100)
      ? "Enter a year like 2026"
      : undefined

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (yearError || !d.title.trim()) return
    const tags = [
      ...new Set(
        d.tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean)
      ),
    ].slice(0, 8)
    save.mutate(
      {
        ...(d.id ? { id: d.id } : { position }),
        projectId: d.projectId,
        title: d.title.trim(),
        summary: d.summary.trim() || null,
        tags,
        year,
        clientName: d.showClient ? d.clientName.trim() || null : null,
      },
      {
        onSuccess: () => {
          toast.success(d.id ? "Work saved" : "Work added")
          onClose()
        },
        onError: (err) => toast.error(errorMessage(err)),
      }
    )
  }

  return (
    <Dialog open={Boolean(draft)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-md">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{d.id ? "Edit work" : "Add work"}</DialogTitle>
          </DialogHeader>
          <Field label="Title" htmlFor="work-title">
            <Input
              id="work-title"
              value={d.title}
              maxLength={100}
              required
              onChange={(e) => set({ title: e.target.value })}
            />
          </Field>
          <Field
            label="Summary"
            htmlFor="work-summary"
            hint="What you did and the result. Up to 500 characters."
          >
            <Textarea
              id="work-summary"
              value={d.summary}
              maxLength={500}
              rows={4}
              onChange={(e) => set({ summary: e.target.value })}
            />
          </Field>
          <div className="grid grid-cols-[1fr_7rem] gap-3">
            <Field
              label="Tags"
              htmlFor="work-tags"
              hint="Separated by commas, up to 8."
            >
              <Input
                id="work-tags"
                value={d.tags}
                placeholder="Branding, Web"
                onChange={(e) => set({ tags: e.target.value })}
              />
            </Field>
            <Field label="Year" htmlFor="work-year" error={yearError}>
              <Input
                id="work-year"
                inputMode="numeric"
                value={d.year}
                onChange={(e) => set({ year: e.target.value })}
              />
            </Field>
          </div>
          <div className="flex flex-col gap-2 rounded-lg border p-3">
            <Label className="flex items-start gap-2 font-normal">
              <Checkbox
                checked={d.showClient}
                onCheckedChange={(v) =>
                  set({
                    showClient: Boolean(v),
                    clientName: v ? d.clientName || d.suggestedClient : "",
                  })
                }
              />
              <span>
                Show the client’s name
                <span className="block text-xs text-muted-foreground">
                  Only with your client’s OK. Otherwise the page shows no
                  client.
                </span>
              </span>
            </Label>
            {d.showClient ? (
              <Input
                aria-label="Client name"
                value={d.clientName}
                maxLength={120}
                onChange={(e) => set({ clientName: e.target.value })}
              />
            ) : null}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending || !d.title.trim()}>
              {save.isPending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

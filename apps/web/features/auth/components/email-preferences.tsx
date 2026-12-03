"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Card, CardContent } from "@workspace/ui/components/card"
import { Checkbox } from "@workspace/ui/components/checkbox"
import { Label } from "@workspace/ui/components/label"
import { Skeleton } from "@workspace/ui/components/skeleton"
import { toast } from "sonner"

import { api, errorMessage, unwrap } from "@/lib/api"

const key = ["me", "email-preferences"] as const

/** "Send me product news": the opt-in to marketing email. */
export function EmailPreferences() {
  const qc = useQueryClient()
  const prefs = useQuery({
    queryKey: key,
    queryFn: () => unwrap(api.GET("/v1/me/email-preferences")),
  })
  const save = useMutation({
    mutationFn: (marketing: boolean) =>
      unwrap(api.PUT("/v1/me/email-preferences", { body: { marketing } })),
    onSuccess: (data) => {
      qc.setQueryData(key, data)
      toast.success(
        data.marketing
          ? "You'll get product news"
          : "You won't get product news"
      )
    },
    onError: (e) => toast.error(errorMessage(e)),
  })
  return (
    <Card>
      <CardContent className="flex flex-col gap-3">
        <p className="text-base font-semibold">Emails from Billleaf</p>
        {prefs.isPending ? (
          <Skeleton className="h-10" />
        ) : (
          <div className="flex items-start gap-3">
            <Checkbox
              id="marketing-emails"
              checked={prefs.data?.marketing ?? false}
              disabled={save.isPending || prefs.isError}
              onCheckedChange={(c) => save.mutate(Boolean(c))}
            />
            <Label
              htmlFor="marketing-emails"
              className="flex flex-col items-start gap-0.5"
            >
              <span>Send me product news and tips</span>
              <span className="text-xs font-normal text-muted-foreground">
                New features and the occasional tip, a few times a year at most.
                Unsubscribe from any of them in one click.
              </span>
            </Label>
          </div>
        )}
        <p className="text-sm text-muted-foreground">
          Emails about your account and your work (sign-in links, invoices,
          payments) and service announcements, such as planned maintenance, are
          always sent.
        </p>
      </CardContent>
    </Card>
  )
}

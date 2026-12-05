"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Card, CardContent } from "@workspace/ui/components/card"
import { Checkbox } from "@workspace/ui/components/checkbox"
import { Label } from "@workspace/ui/components/label"
import { Skeleton } from "@workspace/ui/components/skeleton"
import { toast } from "sonner"

import { api, errorMessage, unwrap } from "@/lib/api"

const key = ["me", "notification-settings"] as const
const NEWS = "platform.news"

/**
 * "News from Billleaf" in the bell (and as a push, in the app): off until
 * the user turns it on (ADR-0031). The other kinds are set in the app.
 */
export function NewsNotificationSetting() {
  const qc = useQueryClient()
  const q = useQuery({
    queryKey: key,
    queryFn: () => unwrap(api.GET("/v1/me/notification-settings")),
  })
  const news = q.data?.items.find((i) => i.type === NEWS)
  const save = useMutation({
    mutationFn: (enabled: boolean) =>
      unwrap(
        api.PUT("/v1/me/notification-settings", {
          body: { type: NEWS, enabled },
        })
      ),
    onSuccess: (data) => {
      qc.setQueryData(key, data)
      toast.success(
        data.items.find((i) => i.type === NEWS)?.enabled
          ? "You'll get news from Billleaf in the bell"
          : "No more news from Billleaf in the bell"
      )
    },
    onError: (e) => toast.error(errorMessage(e)),
  })
  return (
    <Card>
      <CardContent className="flex flex-col gap-3">
        <p className="text-base font-semibold">Notifications from Billleaf</p>
        {q.isPending ? (
          <Skeleton className="h-10" />
        ) : (
          <div className="flex items-start gap-3">
            <Checkbox
              id="news-notifications"
              checked={news?.enabled ?? false}
              disabled={save.isPending || q.isError}
              onCheckedChange={(c) => save.mutate(Boolean(c))}
            />
            <Label
              htmlFor="news-notifications"
              className="flex flex-col items-start gap-0.5"
            >
              <span>News from Billleaf</span>
              <span className="text-xs font-normal text-muted-foreground">
                New features and tips, in the bell and as a push on your phone.
              </span>
            </Label>
          </div>
        )}
        <p className="text-sm text-muted-foreground">
          Service announcements, such as planned maintenance, always show.
          Choose which work notifications you get in the mobile app, under
          Account → Notifications.
        </p>
      </CardContent>
    </Card>
  )
}

"use client"

import { useMutation, useQuery } from "@tanstack/react-query"
import { Button } from "@workspace/ui/components/button"
import Link from "next/link"
import { useSearchParams } from "next/navigation"

import { api, errorMessage, unwrap } from "@/lib/api"

/** The page an unsubscribe link in product news opens. */
export function Unsubscribe() {
  const token = useSearchParams().get("token") ?? ""
  const who = useQuery({
    queryKey: ["unsubscribe", token],
    queryFn: () =>
      unwrap(
        api.GET("/v1/public/email/unsubscribe", {
          params: { query: { token } },
        })
      ),
    enabled: token.length >= 10,
    retry: false,
  })
  const unsubscribe = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST("/v1/public/email/unsubscribe", {
          params: { query: { token } },
        })
      ),
  })

  const done = unsubscribe.isSuccess || who.data?.marketing === false
  return (
    <div className="mx-auto flex max-w-md flex-col gap-4 py-16 text-center">
      <h1 className="text-2xl font-semibold">Unsubscribe</h1>
      {token.length < 10 || who.isError ? (
        <p className="text-muted-foreground">
          {who.isError
            ? errorMessage(who.error)
            : "This link is missing its code."}{" "}
          You can change which emails you get under{" "}
          <Link href="/app" className="underline">
            Your account
          </Link>
          .
        </p>
      ) : who.isPending ? (
        <p className="text-muted-foreground">Checking the link…</p>
      ) : done ? (
        <p className="text-muted-foreground">
          {who.data.email} won&apos;t get product news from Billleaf any more.
          Emails about your account and service announcements still arrive.
          Changed your mind? Turn it back on under{" "}
          <Link href="/app" className="underline">
            Your account
          </Link>
          .
        </p>
      ) : (
        <>
          <p className="text-muted-foreground">
            Stop product news and tips going to {who.data.email}?
          </p>
          <div>
            <Button
              disabled={unsubscribe.isPending}
              onClick={() => unsubscribe.mutate()}
            >
              Unsubscribe
            </Button>
          </div>
          {unsubscribe.isError ? (
            <p className="text-sm text-destructive">
              {errorMessage(unsubscribe.error)}
            </p>
          ) : null}
        </>
      )}
    </div>
  )
}

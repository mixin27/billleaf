"use client"

import { Button } from "@workspace/ui/components/button"
import { Input } from "@workspace/ui/components/input"
import { Label } from "@workspace/ui/components/label"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import * as React from "react"
import { toast } from "sonner"

import { authClient } from "@/lib/auth-client"
import { env } from "@/lib/env"

import { AuthCard } from "./auth-card"

type State = "checking" | "failed"

/**
 * The emailed verification link (`?token=…&next=…`). The link points here
 * rather than at the API, so the browser never opens the API domain; this
 * page verifies the address (which also signs you in) and moves on.
 */
export function VerifyEmailConfirm() {
  const params = useSearchParams()
  const router = useRouter()
  const token = params.get("token")
  const rawNext = params.get("next")
  // Only same-origin relative paths, never protocol-relative URLs.
  const next =
    rawNext?.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/app"
  const [state, setState] = React.useState<State>(token ? "checking" : "failed")
  const started = React.useRef(false)

  React.useEffect(() => {
    // Once: a second call would find the token already used.
    if (!token || started.current) return
    started.current = true
    void authClient.verifyEmail({ query: { token } }).then(({ error }) => {
      if (error) {
        setState("failed")
        return
      }
      toast.success("Email verified")
      router.replace(next)
    })
  }, [token, next, router])

  if (state === "checking")
    return (
      <AuthCard
        title="Verifying your email…"
        description="This takes a moment."
      >
        {null}
      </AuthCard>
    )

  return <ResendVerification next={next} />
}

/** The link was used or expired: send a new one. */
function ResendVerification({ next }: { next: string }) {
  const [email, setEmail] = React.useState("")
  const [pending, setPending] = React.useState(false)
  const [sent, setSent] = React.useState(false)

  if (sent)
    return (
      <AuthCard
        title="Check your email"
        description={`We sent a new verification link to ${email}.`}
        footer={
          <Link href="/sign-in" className="underline">
            Back to sign in
          </Link>
        }
      >
        {null}
      </AuthCard>
    )

  return (
    <AuthCard
      title="This link has expired"
      description="Verification links work once. Enter your email for a new one, or sign in if you've already verified."
      footer={
        <Link href="/sign-in" className="underline">
          Sign in
        </Link>
      }
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault()
          if (!email.trim()) return
          setPending(true)
          const { error } = await authClient.sendVerificationEmail({
            email: email.trim(),
            callbackURL: `${env.NEXT_PUBLIC_APP_URL}${next}`,
          })
          setPending(false)
          if (error) {
            toast.error(error.message ?? "Couldn't send the link")
            return
          }
          setSent(true)
        }}
      >
        <div className="flex flex-col gap-2">
          <Label htmlFor="verify-email">Email</Label>
          <Input
            id="verify-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <Button type="submit" disabled={pending || !email.trim()}>
          {pending ? "Sending…" : "Send a new link"}
        </Button>
      </form>
    </AuthCard>
  )
}

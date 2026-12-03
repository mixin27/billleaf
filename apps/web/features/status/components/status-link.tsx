import { env } from "@/lib/env"

/** "Status" link to the hosted status page; nothing when it isn't set up. */
export function StatusLink({
  className,
  children = "Status",
}: {
  className?: string
  children?: React.ReactNode
}) {
  if (!env.NEXT_PUBLIC_STATUS_URL) return null
  return (
    <a
      href={env.NEXT_PUBLIC_STATUS_URL}
      target="_blank"
      rel="noreferrer"
      className={className}
    >
      {children}
    </a>
  )
}

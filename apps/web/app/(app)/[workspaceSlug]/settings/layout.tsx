import { SettingsHeader } from "@/components/layout/settings-header"

export default function SettingsLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-6">
      <SettingsHeader />
      {children}
    </div>
  )
}

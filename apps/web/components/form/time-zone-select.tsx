"use client"

import { ArrowDown01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  currentZoneName,
  deviceTimeZone,
  TIME_ZONE_SUGGESTIONS,
  timeZoneCity,
  timeZoneLabel,
  utcOffsetLabel,
  zoneOffsetMinutes,
} from "@workspace/contracts"
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@workspace/ui/components/command"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@workspace/ui/components/popover"
import { cn } from "@workspace/ui/lib/utils"
import * as React from "react"

function allZones(): string[] {
  try {
    // Today's names ("Asia/Yangon", not "Asia/Rangoon"), once each.
    return [
      ...new Set([
        ...Intl.supportedValuesOf("timeZone").map(currentZoneName),
        "UTC",
      ]),
    ]
  } catch {
    return [...TIME_ZONE_SUGGESTIONS]
  }
}

/** What search matches: the id, city, offset ("+06:30", "6:30"). */
function keywordsOf(tz: string) {
  const off = utcOffsetLabel(tz)
  return [
    tz,
    tz.replaceAll("_", " "),
    off,
    off.replace("UTC", ""),
    off.replace(/^UTC[+−]0?/, ""),
  ]
}

/**
 * Searchable time zone picker: your device's zone and common ones first,
 * then every zone with its current offset.
 */
export function TimeZoneSelect({
  id,
  value,
  onChange,
  disabled,
}: {
  id?: string
  value: string
  onChange: (tz: string) => void
  disabled?: boolean
}) {
  const [open, setOpen] = React.useState(false)
  const device = React.useMemo(deviceTimeZone, [])
  const zones = React.useMemo(
    () =>
      open
        ? allZones()
            .map((tz) => ({
              tz,
              offset: zoneOffsetMinutes(tz),
              city: timeZoneCity(tz),
            }))
            // West to east, then by city.
            .sort((a, b) => a.offset - b.offset || a.city.localeCompare(b.city))
        : [],
    [open]
  )
  const suggested = [
    ...new Set([
      ...(device ? [device] : []),
      ...(value ? [value] : []),
      ...TIME_ZONE_SUGGESTIONS,
    ]),
  ]
  const pick = (tz: string) => {
    onChange(tz)
    setOpen(false)
  }
  const item = (tz: string, prefix: string) => (
    <CommandItem
      key={`${prefix}${tz}`}
      value={`${prefix}${tz}`}
      keywords={keywordsOf(tz)}
      onSelect={() => pick(tz)}
      data-checked={tz === value}
    >
      <span className="flex-1 truncate">{timeZoneLabel(tz)}</span>
      <span className="truncate text-xs text-muted-foreground">
        {tz === device && prefix ? "Your device" : tz}
      </span>
    </CommandItem>
  )
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        id={id}
        disabled={disabled}
        className={cn(
          "flex h-9 w-full items-center justify-between gap-2 rounded-md border border-input bg-transparent px-3 text-left text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30",
          !value && "text-muted-foreground"
        )}
      >
        <span className="truncate">
          {value
            ? timeZoneLabel(value) === value
              ? value
              : `${timeZoneLabel(value)} · ${value}`
            : "Choose a time zone"}
        </span>
        <HugeiconsIcon
          icon={ArrowDown01Icon}
          size={16}
          className="shrink-0 opacity-50"
        />
      </PopoverTrigger>
      <PopoverContent className="w-(--anchor-width) min-w-80 p-0" align="start">
        <Command>
          <CommandInput placeholder="Search city, region or offset…" />
          <CommandList>
            <CommandEmpty>No time zone found.</CommandEmpty>
            <CommandGroup heading="Suggested">
              {suggested.map((tz) => item(tz, "s:"))}
            </CommandGroup>
            <CommandGroup heading="All time zones">
              {zones.map(({ tz }) => item(tz, ""))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

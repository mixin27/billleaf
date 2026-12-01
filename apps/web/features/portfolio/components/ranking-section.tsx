"use client"

import {
  PORTFOLIO_CATEGORIES,
  type Portfolio,
  type PortfolioCategory,
  RANK_MIN_MEMBERS,
} from "@workspace/contracts"
import { Checkbox } from "@workspace/ui/components/checkbox"
import { Label } from "@workspace/ui/components/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select"
import { toast } from "sonner"

import { FormSection } from "@/components/form/field"
import { errorMessage } from "@/lib/api"

import { useUpdatePortfolio } from "../api/queries"

/**
 * The opt-in ranking (ADR-0024): what the business does, and whether to
 * be ranked against others who do the same this year. Only ever a band.
 */
export function RankingSection({
  portfolio,
  canManage,
}: {
  portfolio: Portfolio
  canManage: boolean
}) {
  const update = useUpdatePortfolio()
  const { category, ranked } = portfolio.settings
  const rank = portfolio.snapshot?.rank ?? null

  const save = (body: {
    category?: PortfolioCategory | null
    ranked?: boolean
  }) =>
    update.mutate(body, {
      onSuccess: () => toast.success("Saved"),
      onError: (e) => toast.error(errorMessage(e)),
    })

  return (
    <FormSection
      title="Ranking"
      description={`Compare your year with others who do the same work. Only a band shows, like "Top 10% in Design", and only once ${RANK_MIN_MEMBERS} pages in your field have joined.`}
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="pf-category">What you do</Label>
        <Select
          items={PORTFOLIO_CATEGORIES}
          value={category}
          disabled={!canManage || update.isPending}
          onValueChange={(c) =>
            save({ category: (c as PortfolioCategory | null) ?? null })
          }
        >
          <SelectTrigger id="pf-category" className="w-full">
            <SelectValue placeholder="Pick one" />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(PORTFOLIO_CATEGORIES).map(([k, label]) => (
              <SelectItem key={k} value={k}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-col gap-3 sm:col-span-2">
        <Label className="flex items-start gap-2 font-normal">
          <Checkbox
            checked={ranked}
            disabled={!canManage || update.isPending || (!ranked && !category)}
            onCheckedChange={(v) => save({ ranked: Boolean(v) })}
          />
          <span>
            Join the ranking
            <span className="block text-xs text-muted-foreground">
              Ranked by points earned this calendar year, once a day. Your page
              shows a band only when you're in the top 25%; nobody sees your
              position or points. Leave any time.
              {!category ? " Pick what you do first." : ""}
            </span>
          </span>
        </Label>
        {ranked ? (
          <p className="rounded-lg bg-muted p-3 text-sm">
            {rank
              ? `This year: ${rank.band} in ${rank.category}. It shows on your page.`
              : "No band to show yet. It appears once enough pages in your field have joined and you're in the top 25%."}
          </p>
        ) : null}
      </div>
    </FormSection>
  )
}

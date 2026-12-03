import { Inject, Injectable, NotFoundException } from "@nestjs/common"
import type { EmailPreferences, UnsubscribeResult } from "@workspace/contracts"
import { user } from "@workspace/db"
import { eq } from "drizzle-orm"

import { ENV, type Env } from "../../core/config/env.js"
import { InjectDb, type Database } from "../../core/database/database.module.js"
import { maskEmail, verifyUnsubscribeToken } from "./unsubscribe-token.js"

/** A user's own choice about product news, and one-click unsubscribe. */
@Injectable()
export class EmailPreferencesService {
  constructor(
    @InjectDb() private readonly db: Database,
    @Inject(ENV) private readonly env: Env
  ) {}

  async get(userId: string): Promise<EmailPreferences> {
    const [u] = await this.db
      .select({ marketing: user.marketingEmails })
      .from(user)
      .where(eq(user.id, userId))
    if (!u) throw new NotFoundException()
    return { marketing: u.marketing ?? false }
  }

  async set(userId: string, p: EmailPreferences): Promise<EmailPreferences> {
    await this.db
      .update(user)
      .set({ marketingEmails: p.marketing, marketingEmailsAt: new Date() })
      .where(eq(user.id, userId))
    return this.get(userId)
  }

  /** Who a link is for, without changing anything. */
  async lookup(token: string): Promise<UnsubscribeResult> {
    const u = await this.byToken(token)
    return { email: maskEmail(u.email), marketing: u.marketing ?? false }
  }

  /** Turns product news off. Safe to repeat. */
  async unsubscribe(token: string): Promise<UnsubscribeResult> {
    const u = await this.byToken(token)
    if (u.marketing)
      await this.db
        .update(user)
        .set({ marketingEmails: false, marketingEmailsAt: new Date() })
        .where(eq(user.id, u.id))
    return { email: maskEmail(u.email), marketing: false }
  }

  private async byToken(token: string) {
    const id = verifyUnsubscribeToken(this.env.BETTER_AUTH_SECRET, token)
    const [u] = id
      ? await this.db
          .select({
            id: user.id,
            email: user.email,
            marketing: user.marketingEmails,
          })
          .from(user)
          .where(eq(user.id, id))
      : []
    if (!u)
      throw new NotFoundException({
        message: "This unsubscribe link isn't valid",
        code: "invalid_unsubscribe_link",
      })
    return u
  }
}

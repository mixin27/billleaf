import Link from "next/link"

import { siteConfig } from "@/config/site"

function Contact() {
  return (
    <a className="underline" href={`mailto:${siteConfig.supportEmail}`}>
      {siteConfig.supportEmail}
    </a>
  )
}

/** The company that runs Billleaf (NEXT_PUBLIC_LEGAL_ENTITY). */
function Operator() {
  return (
    <>
      {siteConfig.legalEntity ?? `the company that operates ${siteConfig.name}`}
    </>
  )
}

function LegalPage({
  title,
  intro,
  children,
}: {
  title: string
  intro: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <article className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-14 text-sm leading-relaxed sm:px-6 [&_h2]:mt-4 [&_h2]:text-base [&_h2]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_ul]:flex [&_ul]:flex-col [&_ul]:gap-1">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
        <p className="text-muted-foreground">
          Last updated {siteConfig.legalUpdated}
        </p>
      </header>
      <p>{intro}</p>
      {children}
    </article>
  )
}

/** /terms */
export function TermsOfService() {
  return (
    <LegalPage
      title="Terms of Service"
      intro={
        <>
          These terms apply when you use {siteConfig.name}, on the web or in the{" "}
          {siteConfig.name} app, to run your work: clients, quotes, contracts,
          projects, time, invoices and payments. {siteConfig.name} is run by{" "}
          <Operator /> (&quot;we&quot;, &quot;us&quot;). By creating an account
          you agree to them. If you use {siteConfig.name} for a business, you
          agree on its behalf.
        </>
      }
    >
      <h2>Your account and workspace</h2>
      <ul>
        <li>
          Give accurate details, keep your password safe, and tell us if you
          think someone else is using your account. Turn on two-factor
          authentication for extra protection.
        </li>
        <li>
          A workspace belongs to its owners. Owners decide who joins, what each
          member can do, and can export or delete the workspace.
        </li>
        <li>You must be old enough to enter a contract where you live.</li>
      </ul>

      <h2>Your content</h2>
      <ul>
        <li>
          Everything you put in {siteConfig.name} — clients, documents, files,
          time entries — stays yours. You give us permission to store, process
          and show it only to run the service for you (for example, to make a
          PDF or email an invoice to your client).
        </li>
        <li>
          You&apos;re responsible for what you send through {siteConfig.name},
          for having the right to use your clients&apos; details, and for your
          invoices, taxes and contracts being correct for your country. We
          don&apos;t give legal, tax or accounting advice.
        </li>
        <li>
          Issued invoices and receipts can&apos;t be edited, only voided or
          credited, so your records stay consistent.
        </li>
        <li>
          Links you share (client portal invoices, time reports, your portfolio)
          can be opened by anyone who has them. Turn them off when they&apos;re
          no longer needed.
        </li>
        <li>
          If you accept crypto payments, you choose the coin, network and
          wallet. {siteConfig.name} only shows your details and records what you
          confirm; it never holds, sends or checks crypto, and you are
          responsible for whether accepting it is allowed where you work.
        </li>
      </ul>

      <h2>Acceptable use</h2>
      <ul>
        <li>
          Don&apos;t use {siteConfig.name} for anything illegal, to send spam or
          fake invoices, to impersonate others, or to break into or overload the
          service.
        </li>
        <li>
          We may suspend an account that breaks these rules or puts other people
          at risk. Where we reasonably can, we&apos;ll tell you why and give you
          a chance to fix it.
        </li>
      </ul>

      <h2>Plans and payment</h2>
      <ul>
        <li>
          The Free plan is free, with the limits shown on the{" "}
          <Link className="underline" href="/pricing">
            pricing page
          </Link>
          . Paid plans are paid in advance for the period you choose.
        </li>
        <li>
          When you pay by bank transfer, mobile wallet or another method we
          list, your plan starts once we&apos;ve matched your payment. Plans
          don&apos;t renew automatically; we remind you before they end.
        </li>
        <li>
          If a paid plan ends, the workspace keeps working for 7 days and then
          moves to the Free plan&apos;s limits. We don&apos;t delete your data
          because a plan ended.
        </li>
        <li>
          Payments are not refundable unless the law requires it or we agree
          otherwise. We may change prices for future periods; a period
          you&apos;ve already paid for keeps its price.
        </li>
      </ul>

      <h2>Availability and changes</h2>
      <ul>
        <li>
          We work to keep {siteConfig.name} available and your data backed up,
          but we can&apos;t promise it will never be interrupted. Keep your own
          copies of documents you&apos;re required to keep.
        </li>
        <li>
          We improve the service over time and may change or remove features. If
          we change these terms in a way that matters, we&apos;ll tell you
          before the change applies.
        </li>
      </ul>

      <h2>The mobile app</h2>
      <ul>
        <li>
          The {siteConfig.name} app is provided under these terms. If you got it
          from Apple&apos;s App Store, Apple&apos;s{" "}
          <a
            className="underline"
            href="https://www.apple.com/legal/internet-services/itunes/dev/stdeula/"
          >
            Standard End User License Agreement
          </a>{" "}
          also applies; where they differ, these terms apply between you and us.
          Apple and Google are not responsible for the app or its support.
        </li>
        <li>Plans are bought on the web, not through the app stores.</li>
      </ul>

      <h2>Ending</h2>
      <ul>
        <li>
          You can stop at any time. Owners can download all workspace data as
          CSV files and delete the workspace in Settings. You can{" "}
          <Link className="underline" href="/account-deletion">
            delete your account
          </Link>{" "}
          in the app or on the web.
        </li>
        <li>
          Deleting a workspace removes its records and files permanently;
          backups expire on their normal schedule.
        </li>
      </ul>

      <h2>Liability</h2>
      <p>
        {siteConfig.name} is provided &quot;as is&quot;. To the extent the law
        allows, we aren&apos;t liable for indirect or consequential losses, and
        our total liability for any claim is limited to what you paid us in the
        12 months before it. Nothing here limits rights you have under consumer
        law that can&apos;t be excluded.
      </p>

      <h2>Law</h2>
      <p>
        These terms are governed by the laws of {siteConfig.legalCountry}. We
        will try to settle any disagreement with you informally first.
      </p>

      <h2>Contact</h2>
      <p>
        Questions about these terms: <Contact />.
      </p>
    </LegalPage>
  )
}

/** /privacy */
export function PrivacyPolicy() {
  return (
    <LegalPage
      title="Privacy Policy"
      intro={
        <>
          This explains what <Operator /> collects when you use{" "}
          {siteConfig.name} on the web or in the {siteConfig.name} app for
          iPhone, iPad and Android, why, and what you can do about it. In short:
          we use your data to run the service for you, we don&apos;t sell it or
          use it for advertising, and you can take it with you or delete it.
        </>
      }
    >
      <h2>Who we are</h2>
      <p>
        {siteConfig.name} is run by <Operator />, registered in{" "}
        {siteConfig.legalCountry}, which is responsible for your account and
        billing data. Contact: <Contact />.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li>
          <strong>Account:</strong> your name, email address, password (stored
          hashed, never readable), two-factor settings, and if you sign in with
          Google, your Google account&apos;s name and email.
        </li>
        <li>
          <strong>Workspace content:</strong> what you and your team enter: your
          business profile, clients and their contacts, quotes, contracts,
          projects, time entries, invoices, payments, cashbooks, expenses,
          payment methods (including bank, wallet or crypto wallet details you
          choose to show your clients), receipt photos and other files.
        </li>
        <li>
          <strong>Your clients and visitors:</strong> when they use the client
          portal, the email they sign in with, and the name, time, IP address
          and browser used to accept a quote, sign a contract or upload a
          payment proof (kept as a record of what happened). If you publish a
          portfolio page, what visitors send through &quot;Hire me&quot; and
          testimonials they leave. Shared time-report links are read without an
          account; we only record when a link was last opened.
        </li>
        <li>
          <strong>The mobile app:</strong> a push-notification token for your
          phone, its model name and the app version, so we can send the
          notifications you turn on. Photos are used only when you choose to
          attach a receipt, with the camera or photo library. Recent workspace
          data is kept on the phone so the app works offline; signing out
          removes it.
        </li>
        <li>
          <strong>Usage and security:</strong> sign-in sessions, IP addresses
          and browser or device details, and an audit log of important actions
          in each workspace.
        </li>
        <li>
          <strong>Billing:</strong> the plan you pay for, the amounts, and the
          payment screenshots and references (such as a transaction hash) you
          upload.
        </li>
      </ul>
      <p>
        Portfolio page statistics are counted without cookies: a visitor is a
        one-day, one-way hash that is never stored with the counts and
        can&apos;t be linked across days.
      </p>

      <h2>How we use it</h2>
      <ul>
        <li>
          To run {siteConfig.name}: store your work, make PDFs, send the emails
          and notifications you ask for, keep your devices in sync, and show
          your clients their documents.
        </li>
        <li>
          To keep it secure: verify sign-ins, stop spam and abuse, and
          investigate problems.
        </li>
        <li>
          To email you about your account, your plan and the service: sign-in
          and security emails, billing, and announcements such as planned
          maintenance, outages or changes to these terms. These always come,
          because they&apos;re part of running your account.
        </li>
        <li>
          To send product news and tips, only if you opt in (when you sign up,
          or under Your account). Every such email has a one-click unsubscribe
          link, and you can turn it off in the app at any time. We record when
          you opted in or out.
        </li>
      </ul>
      <p>
        For your workspace content, you decide what goes in and why; we process
        it on your behalf. For your account and billing data, we decide, to
        provide and secure the service. We don&apos;t use your data to train AI
        models, and we don&apos;t track you across other apps or websites.
      </p>

      <h2>Who else handles it</h2>
      <p>
        We don&apos;t sell personal data or share it for advertising. We use a
        small number of service providers to run {siteConfig.name}, only for
        that purpose and under their own security commitments:
      </p>
      <ul>
        <li>server hosting, databases, file storage and backups;</li>
        <li>email delivery: Resend;</li>
        <li>
          Anthropic, only when you use <strong>Scan receipt</strong>: the photo
          or PDF you scan is sent to Anthropic&apos;s Claude API to read the
          amount, date and shop. Anthropic doesn&apos;t use it to train its
          models;
        </li>
        <li>
          push notifications: Expo, which passes notifications to Apple Push
          Notification service and Firebase Cloud Messaging (Google);
        </li>
        <li>
          Cloudflare, for our domain&apos;s network and to check that portfolio
          enquiries come from people (Turnstile);
        </li>
        <li>Google, only if you choose to sign in with Google;</li>
        <li>error reporting, so we can fix bugs (when enabled).</li>
      </ul>
      <p>
        These providers may process data outside your country. Staff can access
        a workspace only to support you or to keep the service safe, and every
        such access is recorded. We may disclose data if the law requires it.
      </p>

      <h2>Cookies</h2>
      <p>
        We use only the cookies needed to keep you signed in and to remember
        settings such as the sidebar and theme. No advertising or tracking
        cookies.
      </p>

      <h2>How long we keep it</h2>
      <ul>
        <li>
          Account: until you delete it. Workspace content: until an owner
          deletes it or the workspace is deleted.
        </li>
        <li>
          Push tokens: until you sign out, turn notifications off, or the app is
          removed from your phone.
        </li>
        <li>
          Backups: overwritten on a rolling schedule (normally within a few
          weeks).
        </li>
        <li>
          Security and billing records: as long as needed for security, legal
          and accounting purposes.
        </li>
      </ul>

      <h2>Your choices</h2>
      <ul>
        <li>
          See and correct your details in the app. Workspace owners can download
          every record as CSV files and delete the workspace in Settings.
        </li>
        <li>
          <strong>Delete your account</strong> in the app (Account → Delete
          account) or on the web (Your account → Delete account). See{" "}
          <Link className="underline" href="/account-deletion">
            account deletion
          </Link>{" "}
          for what is removed and what is kept.
        </li>
        <li>
          Turn notifications off by kind in the app, or for {siteConfig.name} in
          your phone&apos;s settings.
        </li>
        <li>
          Stop product news with the unsubscribe link in any of those emails, or
          under Your account → Emails from {siteConfig.name}.
        </li>
        <li>
          To access, correct, export or delete personal data we hold about you,
          or to ask a question, contact <Contact />. We answer within 30 days.
          If you&apos;re one of our users&apos; clients, contact the business
          that sent you the document first, as they control that data.
        </li>
      </ul>

      <h2>Children</h2>
      <p>
        {siteConfig.name} is a business tool and isn&apos;t meant for children.
        We don&apos;t knowingly collect data from anyone under 16.
      </p>

      <h2>Security</h2>
      <p>
        Connections are encrypted, passwords are hashed, files are private and
        shared through short-lived links, and each workspace&apos;s data is kept
        separate from every other. No system is perfect; if a breach affects
        you, we&apos;ll tell you without undue delay.
      </p>

      <h2>Changes</h2>
      <p>
        If we change this policy in a way that matters, we&apos;ll tell you
        before it applies. Questions: <Contact />.
      </p>
    </LegalPage>
  )
}

/** /account-deletion: what deleting your account does, and how. */
export function AccountDeletion() {
  return (
    <LegalPage
      title="Delete your account"
      intro={
        <>
          You can delete your {siteConfig.name} account yourself at any time,
          from the app or the web. It can&apos;t be undone.
        </>
      }
    >
      <h2>How</h2>
      <ul>
        <li>
          <strong>In the app:</strong> open Account (your initials at the top of
          Home), then <strong>Delete account</strong>, and enter your password.
        </li>
        <li>
          <strong>On the web:</strong> sign in, open{" "}
          <strong>Your account</strong>, then <strong>Delete account</strong>.
        </li>
        <li>
          Can&apos;t sign in? Email <Contact /> from the address on the account
          and we&apos;ll delete it within 30 days.
        </li>
      </ul>

      <h2>Before you delete</h2>
      <p>
        If you&apos;re the only owner of a workspace, make someone else an owner
        or delete the workspace first (Settings → Workspace, on the web). Owners
        can download every record as CSV files before deleting.
      </p>

      <h2>What is deleted</h2>
      <ul>
        <li>
          Your account: name, email, password, sessions, two-factor settings and
          sign-in connections.
        </li>
        <li>Your phones&apos; push tokens and your notification choices.</li>
        <li>
          Your membership of every workspace. A running timer is stopped first.
        </li>
        <li>Workspaces you delete, with all their records and files.</li>
      </ul>

      <h2>What is kept</h2>
      <ul>
        <li>
          Workspaces you belong to but don&apos;t solely own stay with their
          other owners, including time you tracked there (shown under your name)
          and documents you created, because they are the business&apos;s
          records.
        </li>
        <li>
          The workspace audit log entry that recorded the deletion, and billing
          records we must keep by law, for as long as required.
        </li>
        <li>Backups, until they are overwritten (normally within weeks).</li>
      </ul>
    </LegalPage>
  )
}

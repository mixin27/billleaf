#!/usr/bin/env node
/**
 * Fills an EMPTY workspace with realistic demo data for app store
 * screenshots and App Review: a small design studio with clients,
 * projects, a week of time (and a timer running), invoices in every state,
 * quotes, a signed contract, two books and some expenses.
 *
 * You create the account and workspace yourself, put it on Pro (so time
 * tracking shows), and in Settings → General set the currency to USD and
 * the time zone to Asia/Yangon. Then make a workspace API key under
 * Settings → API keys with "Read & write" and run:
 *
 *   BILLLEAF_API_URL=https://… BILLLEAF_API_KEY=blk_… \
 *     node apps/mobile/store/seed-demo.mjs
 *
 * The key stays in your shell; revoke it afterwards. API keys can't touch
 * books (cashbooks), so add those in the app. The script refuses to
 * run on a workspace that already has clients, so it can't mix demo data
 * into real books.
 */

const API = process.env.BILLLEAF_API_URL
const KEY = process.env.BILLLEAF_API_KEY
if (!API || !KEY)
  throw new Error("Set BILLLEAF_API_URL and BILLLEAF_API_KEY (a blk_… key)")

async function call(method, path, body) {
  const res = await fetch(API.replace(/\/$/, "") + path, {
    method,
    headers: {
      authorization: `Bearer ${KEY}`,
      ...(body ? { "content-type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  if (!res.ok)
    throw new Error(`${method} ${path} → ${res.status} ${text.slice(0, 300)}`)
  return text ? JSON.parse(text) : null
}
const get = (p) => call("GET", p)
const post = (p, b = {}) => call("POST", p, b)

const today = new Date()
const day = (offset) => {
  const d = new Date(today)
  d.setDate(d.getDate() + offset)
  return d.toISOString().slice(0, 10)
}
/** A time on a day, in Myanmar time (the workspace's zone). */
const at = (offset, hh, mm = 0) => {
  const d = new Date(`${day(offset)}T00:00:00+06:30`)
  d.setMinutes(hh * 60 + mm)
  return d.toISOString()
}
const usd = (n) => Math.round(n * 100)

// ── Only into an empty workspace ──────────────────────────────────
const existing = await get("/v1/clients?pageSize=1")
if (existing.total > 0 && process.env.FORCE !== "1")
  throw new Error(
    "This workspace already has clients. Use a new, empty workspace (or FORCE=1)."
  )

// ── Clients and projects ──────────────────────────────────────────
const client = async (name, email) =>
  (await post("/v1/clients", { name, email, currency: "USD" })).id
const teak = await client("Golden Teak Café", "orders@goldenteak.example")
const nova = await client("Nova Fitness", "hello@novafitness.example")
const river = await client("Riverside Dental", "admin@riversidedental.example")
const pagoda = await client("Pagoda Prints", "studio@pagodaprints.example")

const project = async (name, clientId, rate) =>
  (
    await post("/v1/projects", {
      name,
      clientId,
      billing: "hourly",
      currency: "USD",
      hourlyRate: usd(rate),
    })
  ).id
const brand = await project("Brand refresh", teak, 45)
const web = await project("Website redesign", nova, 55)
const app = await project("Booking app UI", river, 60)
const print = await project("Festival posters", pagoda, 40)

// ── A week of time, and a timer running now ───────────────────────
const log = (projectId, offset, from, mins, description) =>
  post("/v1/time-entries", {
    projectId,
    description,
    startedAt: at(offset, from),
    endedAt: at(offset, from, mins),
    billable: true,
  })
for (const [p, o, h, m, d] of [
  [brand, -6, 9, 150, "Logo concepts"],
  [web, -6, 13, 120, "Homepage wireframes"],
  [app, -5, 10, 180, "Booking flow screens"],
  [brand, -5, 15, 90, "Colour palette"],
  [web, -4, 9, 210, "Homepage design"],
  [print, -3, 10, 120, "Poster layouts"],
  [app, -3, 14, 150, "Design system"],
  [web, -2, 9, 90, "Client review call"],
  [brand, -2, 11, 120, "Menu board"],
  [app, -1, 10, 240, "Prototype"],
  [print, -1, 15, 60, "Print-ready files"],
  [web, 0, 9, 105, "Mobile layouts"],
])
  await log(p, o, h, m, d)
await post("/v1/time-entries/start", {
  projectId: app,
  description: "Appointment calendar",
  billable: true,
})

// ── Invoices: paid, part paid, open, overdue ──────────────────────
const invoice = async (clientId, title, issueOffset, lines, pay) => {
  const inv = await post("/v1/invoices", {
    clientId,
    title,
    issueDate: day(issueOffset),
    dueDate: day(issueOffset + 14),
    lines,
  })
  await post(`/v1/invoices/${inv.id}/issue`)
  if (pay)
    await post(`/v1/invoices/${inv.id}/payments`, {
      amount: pay,
      paidOn: day(issueOffset + 7),
      method: "mobile_wallet",
    })
  return inv
}
await invoice(
  teak,
  "Brand refresh — phase 1",
  -40,
  [
    { description: "Logo design", quantity: 1, unitPrice: usd(650) },
    { description: "Brand guidelines", quantity: 1, unitPrice: usd(350) },
  ],
  usd(1000)
)
await invoice(
  nova,
  "Website — discovery",
  -20,
  [
    {
      description: "UX research and sitemap",
      quantity: 16,
      unitPrice: usd(55),
    },
  ],
  usd(400)
)
await invoice(
  pagoda,
  "Festival posters",
  -30,
  [{ description: "Poster series (4)", quantity: 4, unitPrice: usd(120) }],
  0
)
await invoice(
  river,
  "Booking app — UI design",
  -3,
  [
    { description: "Booking flow screens", quantity: 12, unitPrice: usd(60) },
    { description: "Design system", quantity: 8, unitPrice: usd(60) },
  ],
  0
)

// ── Quotes and a signed contract ──────────────────────────────────
const quote = await post("/v1/quotes", {
  clientId: river,
  title: "Patient portal design",
  validUntil: day(21),
  lines: [
    { description: "Discovery workshop", quantity: 1, unitPrice: usd(400) },
    { description: "UI design", quantity: 40, unitPrice: usd(60) },
  ],
})
await post(`/v1/quotes/${quote.id}/send`)
const accepted = await post("/v1/quotes", {
  clientId: nova,
  title: "Website redesign",
  lines: [
    { description: "Design and build", quantity: 1, unitPrice: usd(4800) },
  ],
})
await post(`/v1/quotes/${accepted.id}/send`)
await post(`/v1/quotes/${accepted.id}/accept`)
const contract = await post("/v1/contracts", {
  clientId: nova,
  quoteId: accepted.id,
  title: "Website design agreement",
  body: "This agreement covers the design and build of the Nova Fitness website, as quoted.\n\n**Payment:** 50% to start, 50% on launch.",
})
await post(`/v1/contracts/${contract.id}/send`)
await post(`/v1/contracts/${contract.id}/sign`, { signedByName: "Aung Min" })

// ── Books (API keys can't create them: add them in the app) ────────
try {
  await get("/v1/cashbooks")
  console.log("Skipping books: add Studio (USD) and Cash (MMK) in the app.")
} catch {
  console.log("Books are off limits to API keys: add them in the app.")
}

// ── Expenses ──────────────────────────────────────────────────────
for (const [vendor, amount, o, description] of [
  ["Figma", usd(15), -10, "Design tool"],
  ["Adobe", usd(55), -12, "Creative Cloud"],
  ["Myanmar Printing", usd(86), -5, "Poster proofs"],
])
  await post("/v1/expenses", {
    vendor,
    description,
    amount,
    spentOn: day(o),
    currency: "USD",
    paymentMethod: "card",
  })

console.log("Demo data added. Revoke the API key you used.")

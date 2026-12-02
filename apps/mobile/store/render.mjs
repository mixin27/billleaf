#!/usr/bin/env node
/**
 * Store graphics from real app screenshots: each screenshot framed in a
 * phone with a caption on the brand background, at every size the App
 * Store and Google Play ask for, plus Play's feature graphic and icon, and
 * a preview of the App Store search result. Renders HTML with the e2e
 * package's Playwright (Chromium).
 *
 *   node apps/mobile/store/render.mjs \
 *     --raw internal/store/raw --out internal/store/assets \
 *     [--badge path/to/endorsement.svg --badge-dark path/to/endorsement-dark.svg]
 *
 * Screenshots are 1080×2400 Android captures named as in SHOTS; the status
 * bar and gesture bar are cropped off. The optional badge ("by <company>")
 * goes on the feature graphic only.
 */
import { readFileSync, mkdirSync, existsSync, copyFileSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const here = dirname(fileURLToPath(import.meta.url))
const repo = resolve(here, "../../..")
const require = createRequire(join(repo, "apps/e2e/package.json"))
const { chromium } = require("@playwright/test")

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`)
  return i > 0 ? process.argv[i + 1] : fallback
}
const RAW = resolve(arg("raw", join(repo, "internal/store/raw")))
const OUT = resolve(arg("out", join(repo, "internal/store/assets")))
const BADGE = arg("badge")
const BADGE_DARK = arg("badge-dark", BADGE)

/** In order: the first three are what App Store search results show. */
const SHOTS = [
  {
    file: "01-home.png",
    title: "Your business at a glance",
    sub: "Cash on hand, what's owed, and what needs you",
  },
  {
    file: "02-timer.png",
    title: "Track time anywhere",
    sub: "One tap to start, live on your Lock Screen and the web",
  },
  {
    file: "07-invoices.png",
    title: "Know who owes you",
    sub: "Overdue and open invoices, front and centre",
  },
  {
    file: "04-invoice-time.png",
    title: "Turn hours into invoices",
    sub: "Pick the dates and entries, see the total, done",
  },
  {
    file: "03-invoice.png",
    title: "Invoices in a few taps",
    sub: "Write, issue, share as PDF and record payments",
  },
  {
    file: "05-book.png",
    title: "Keep your books",
    sub: "Cash in and out for the studio, home or a project",
  },
  {
    file: "06-client.png",
    title: "Every client in one place",
    sub: "Quotes, contracts, invoices and time, together",
  },
  {
    file: "08-time.png",
    title: "See your whole week",
    sub: "Every entry, project and billable hour",
  },
  {
    file: "09-edit-home.png",
    title: "Make Home yours",
    sub: "Hold and drag sections into the order you want",
  },
]

/** Pixels cropped from a 1080×2400 capture: status bar, gesture bar. */
const CROP_TOP = 100
const CROP_BOTTOM = 56
const CAP_W = 1080
const CAP_H = 2400

const INK = "#142B2B"
const GREEN = "#15803D"
const LEAF = "#22A355"
const CREAM = "#F2F1EC"

const dataUri = (file, type) =>
  `data:${type};base64,${readFileSync(file).toString("base64")}`
const lockup = readFileSync(
  join(repo, "packages/brand/src/svg/lockup.svg"),
  "utf8"
)
const lockupDark = readFileSync(
  join(repo, "packages/brand/src/svg/lockup-dark.svg"),
  "utf8"
)

const fonts = `<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Manrope:wght@600;700;800&family=Inter:wght@400;500&display=swap" rel="stylesheet">`

const PHONE = { w: CAP_W, h: CAP_H, top: CROP_TOP, bottom: CROP_BOTTOM }
/** Pixel Tablet captures in portrait. */
const TABLET = { w: 1600, h: 2560, top: 58, bottom: 48 }

/** A clean status bar (9:41, signal, Wi-Fi, battery), like Apple's own shots. */
function statusBar(height, width) {
  const f = height * 0.42
  const icon = (d, w) =>
    `<svg viewBox="0 0 ${w} 12" style="height:${f * 0.85}px" fill="currentColor">${d}</svg>`
  return `<div class="sb" style="position:absolute;left:0;top:0;width:${width}px;height:${height}px;display:flex;align-items:center;justify-content:space-between;padding:0 ${height * 0.62}px;font:600 ${f}px -apple-system,Inter,sans-serif;color:#111">
    <span>9:41</span>
    <span style="display:flex;gap:${f * 0.35}px;align-items:center">
      ${icon('<rect x="0" y="8" width="3" height="4" rx="1"/><rect x="5" y="5.5" width="3" height="6.5" rx="1"/><rect x="10" y="3" width="3" height="9" rx="1"/><rect x="15" y="0" width="3" height="12" rx="1"/>', 18)}
      ${icon('<path d="M8.5 11.5l2.4-2.8a3.6 3.6 0 0 0-4.8 0zM3.6 6.2l1.6 1.9a5.7 5.7 0 0 1 6.6 0l1.6-1.9a8.3 8.3 0 0 0-9.8 0zM1 3.2l1.6 1.9a9.3 9.3 0 0 1 11.8 0L16 3.2A12 12 0 0 0 1 3.2z"/>', 17)}
      ${icon('<rect x="0.5" y="0.5" width="22" height="11" rx="3" fill="none" stroke="currentColor" opacity=".45"/><rect x="2" y="2" width="17" height="8" rx="1.8"/><rect x="23.5" y="4" width="1.5" height="4" rx=".7" opacity=".45"/>', 26)}
    </span>
  </div>`
}

/**
 * A device showing a capture, `w` px wide: the capture's own status bar is
 * covered by a clean one in the app's background colour (sampled at
 * render time), and the gesture bar is cropped off.
 */
function phone(src, w, cap = PHONE) {
  const tablet = cap === TABLET
  const bezel = Math.round(w * (tablet ? 0.028 : 0.035))
  const inner = w - bezel * 2
  const scale = inner / cap.w
  const visible = (cap.h - cap.bottom) * scale
  const radius = Math.round(w * (tablet ? 0.05 : 0.13))
  return `<div style="width:${w}px;padding:${bezel}px;border-radius:${radius}px;background:#0E1414;box-shadow:0 ${w * 0.05}px ${w * 0.12}px rgba(20,43,43,.35)">
    <div style="position:relative;width:${inner}px;height:${visible}px;overflow:hidden;border-radius:${Math.round(radius * 0.78)}px;background:#fff">
      <img class="cap" src="${src}" style="display:block;width:${inner}px">
      <div class="sbg" data-y="${cap.top + 8}" style="position:absolute;left:0;top:0;width:${inner}px;height:${cap.top * scale}px;background:#F5F7F6"></div>
      ${statusBar(cap.top * scale, inner)}
    </div>
  </div>`
}

/** One framed screenshot: caption on top, the phone running off the bottom. */
function screenshotHtml(shot, W, H, cap = PHONE) {
  const s = W / 1320
  const src = dataUri(
    join(cap === TABLET ? join(RAW, "tablet") : RAW, shot.file),
    "image/png"
  )
  // The phone starts under the caption and may run off the bottom a little.
  const top = Math.max(H * 0.215, 640 * s)
  const phoneW = Math.round(Math.min(W * 0.84, (H * 1.05 - top) / 2.2))
  return `<!doctype html><html><head><meta charset="utf-8">${fonts}<style>
  *{margin:0;box-sizing:border-box}
  body{width:${W}px;height:${H}px;overflow:hidden;background:${CREAM};font-family:Inter,sans-serif;position:relative}
  .blob{position:absolute;border-radius:50%;filter:blur(${60 * s}px);opacity:.55}
  h1{font-family:Manrope,sans-serif;font-weight:800;color:${INK};font-size:${108 * s}px;line-height:1.04;letter-spacing:-.025em;text-align:center}
  p{font-size:${46 * s}px;color:#3E5252;text-align:center;margin-top:${28 * s}px;line-height:1.3}
  .top{position:absolute;top:${150 * s}px;left:${90 * s}px;right:${90 * s}px}
  .ph{position:absolute;left:50%;transform:translateX(-50%);top:${top}px}
  </style></head><body>
  <div class="blob" style="width:${900 * s}px;height:${900 * s}px;background:${LEAF};left:${-300 * s}px;top:${H * 0.45}px"></div>
  <div class="blob" style="width:${700 * s}px;height:${700 * s}px;background:#A7E3B9;right:${-260 * s}px;top:${H * 0.2}px"></div>
  <div class="top"><h1>${shot.title}</h1><p>${shot.sub}</p></div>
  <div class="ph">${phone(src, cap === TABLET ? Math.round(Math.min(W * 0.88, (H * 1.14 - top) / 1.6)) : phoneW, cap)}</div>
  </body></html>`
}

function featureGraphicHtml() {
  const a = dataUri(join(RAW, "01-home.png"), "image/png")
  const b = dataUri(join(RAW, "02-timer.png"), "image/png")
  const badge =
    BADGE_DARK && existsSync(BADGE_DARK)
      ? readFileSync(BADGE_DARK, "utf8").replace(
          "<svg ",
          '<svg style="height:22px;width:auto" '
        )
      : ""
  return `<!doctype html><html><head><meta charset="utf-8">${fonts}<style>
  *{margin:0;box-sizing:border-box}
  body{width:1024px;height:500px;overflow:hidden;background:radial-gradient(circle at 78% 30%, #1E4A3A 0%, ${INK} 60%);font-family:Inter,sans-serif;position:relative;color:${CREAM}}
  .copy{position:absolute;left:64px;top:92px;width:470px}
  .copy svg.logo{height:62px;width:auto}
  h1{font-family:Manrope,sans-serif;font-weight:800;font-size:44px;line-height:1.08;letter-spacing:-.02em;margin-top:28px}
  p{font-size:20px;opacity:.8;margin-top:14px;line-height:1.35}
  .badge{position:absolute;left:64px;bottom:34px;opacity:.9}
  .p1{position:absolute;left:600px;top:70px;transform:rotate(-6deg)}
  .p2{position:absolute;left:790px;top:120px;transform:rotate(5deg)}
  </style></head><body>
  <div class="copy">${lockupDark.replace("<svg ", '<svg class="logo" ')}
    <h1>Invoices, time and books for freelancers</h1>
    <p>Quotes, contracts, payments and a live timer, in sync with the web.</p>
  </div>
  <div class="p1">${phone(a, 200)}</div>
  <div class="p2">${phone(b, 200)}</div>
  ${badge ? `<div class="badge">${badge}</div>` : ""}
  </body></html>`
}

/**
 * App Store "Header and Search Results" art: the logo and three phones on
 * the brand background, no other text (it may be cropped or covered).
 */
function promoHtml(W, H) {
  const k = W / 3840
  const shots = ["07-invoices.png", "01-home.png", "02-timer.png"].map((f) =>
    dataUri(join(RAW, f), "image/png")
  )
  const pw = Math.round(Math.min(H * 0.42, W * 0.2))
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  *{margin:0;box-sizing:border-box}
  body{width:${W}px;height:${H}px;overflow:hidden;position:relative;background:radial-gradient(circle at 70% 35%, #1F5A41 0%, ${INK} 58%, #0C1A1A 100%)}
  .glow{position:absolute;border-radius:50%;filter:blur(${160 * k}px);opacity:.45}
  .logo{position:absolute;left:${300 * k}px;top:50%;transform:translateY(-50%)}
  .logo svg{height:${Math.min(H * 0.17, W * 0.06)}px;width:auto}
  .ph{position:absolute;top:50%}
  </style></head><body>
  <div class="glow" style="width:${1400 * k}px;height:${1400 * k}px;background:${LEAF};right:${300 * k}px;top:${-300 * k}px"></div>
  <div class="glow" style="width:${900 * k}px;height:${900 * k}px;background:${GREEN};left:${-200 * k}px;bottom:${-400 * k}px"></div>
  <div class="logo">${lockupDark}</div>
  <div class="ph" style="right:${W * 0.3}px;transform:translateY(-44%) rotate(-5deg)">${phone(shots[0], pw * 0.88)}</div>
  <div class="ph" style="right:${W * 0.06}px;transform:translateY(-44%) rotate(5deg)">${phone(shots[2], pw * 0.88)}</div>
  <div class="ph" style="right:${W * 0.17}px;transform:translateY(-50%)">${phone(shots[1], pw)}</div>
  </body></html>`
}

/** How the listing looks in App Store search: icon, name, subtitle, 3 shots. */
function searchPreviewHtml(shots) {
  const icon = dataUri(
    join(repo, "packages/brand/assets/app-icon-1024.png"),
    "image/png"
  )
  return `<!doctype html><html><head><meta charset="utf-8">${fonts}<style>
  *{margin:0;box-sizing:border-box}
  body{width:1170px;padding:48px;background:#fff;font-family:-apple-system,Inter,sans-serif}
  .row{display:flex;align-items:center;gap:28px}
  .icon{width:150px;height:150px;border-radius:34px;box-shadow:0 0 0 1px #eee}
  .name{font-size:40px;font-weight:600;color:#111}
  .sub{font-size:30px;color:#888;margin-top:4px}
  .get{margin-left:auto;background:#F0F0F5;color:#0A66FF;font-weight:700;font-size:30px;padding:12px 44px;border-radius:40px}
  .shots{display:flex;gap:18px;margin-top:36px}
  .shots img{width:342px;border-radius:24px;box-shadow:0 0 0 1px #eee}
  </style></head><body>
  <div class="row"><img class="icon" src="${icon}"><div><div class="name">Billleaf: Invoices &amp; Time</div><div class="sub">Clients, quotes, time &amp; books</div></div><div class="get">Get</div></div>
  <div class="shots">${shots.map((f) => `<img src="${dataUri(f, "image/png")}">`).join("")}</div>
  </body></html>`
}

const SETS = [
  // App Store: iPhone 6.9" and 6.3" (Dynamic Island), 6.5", iPhone Duo.
  { dir: "app-store/iphone-6.9", W: 1320, H: 2868, max: 10 },
  { dir: "app-store/iphone-6.3", W: 1206, H: 2622, max: 10 },
  { dir: "app-store/iphone-6.5", W: 1284, H: 2778, max: 10 },
  { dir: "app-store/iphone-duo", W: 1398, H: 2034, max: 10 },
  // Google Play phone screenshots (9:16), up to 8.
  { dir: "play/phone", W: 1080, H: 1920, max: 8 },
  // Tablets, from tablet captures in raw/tablet/ (when there are some).
  { dir: "app-store/ipad-13", W: 2064, H: 2752, max: 10, cap: TABLET },
  { dir: "play/tablet-10", W: 1600, H: 2560, max: 8, cap: TABLET },
  { dir: "play/tablet-7", W: 1200, H: 1920, max: 8, cap: TABLET },
]

const browser = await chromium.launch()
const page = await browser.newPage()
/** Give each clean status bar the colour of the app right under it. */
async function paintStatusBars() {
  await page.evaluate(async () => {
    for (const bg of document.querySelectorAll(".sbg")) {
      const img = bg.parentElement.querySelector("img.cap")
      if (!img.complete) await new Promise((r) => (img.onload = r))
      const c = document.createElement("canvas")
      c.width = img.naturalWidth
      c.height = img.naturalHeight
      const ctx = c.getContext("2d")
      ctx.drawImage(img, 0, 0)
      const y = Number(bg.dataset.y)
      const [r, g, b] = ctx.getImageData(20, y, 1, 1).data
      bg.style.background = `rgb(${r},${g},${b})`
      // White text on a dark app bar.
      if (r * 0.3 + g * 0.59 + b * 0.11 < 110)
        bg.nextElementSibling.style.color = "#fff"
    }
  })
}

async function render(html, W, H, file) {
  await page.setViewportSize({ width: W, height: H })
  await page.setContent(html, { waitUntil: "networkidle" })
  await page.evaluate(() => document.fonts.ready)
  await paintStatusBars()
  mkdirSync(dirname(file), { recursive: true })
  await page.screenshot({ path: file, type: "png" })
  console.log("✓", file.replace(repo + "/", ""))
}

const shots = SHOTS.filter((s) => existsSync(join(RAW, s.file)))
const tabletShots = SHOTS.filter((s) => existsSync(join(RAW, "tablet", s.file)))
for (const set of SETS)
  for (const [i, shot] of (set.cap === TABLET ? tabletShots : shots)
    .slice(0, set.max)
    .entries())
    await render(
      screenshotHtml(shot, set.W, set.H, set.cap),
      set.W,
      set.H,
      join(
        OUT,
        set.dir,
        `${String(i + 1).padStart(2, "0")}-${shot.file.replace(/^\d+-/, "")}`
      )
    )

await render(
  featureGraphicHtml(),
  1024,
  500,
  join(OUT, "play/feature-graphic.png")
)
await render(
  promoHtml(3840, 1646),
  3840,
  1646,
  join(OUT, "app-store/header-3840x1646.png")
)
await render(
  promoHtml(3840, 2560),
  3840,
  2560,
  join(OUT, "app-store/search-results-3840x2560.png")
)

// Play's 512 icon: the brand's own export.
mkdirSync(join(OUT, "play"), { recursive: true })
copyFileSync(
  join(repo, "packages/brand/assets/icon-512.png"),
  join(OUT, "play/icon-512.png")
)

// The App Store search result, from the first three 6.9" screenshots.
const first3 = shots
  .slice(0, 3)
  .map((s, i) =>
    join(
      OUT,
      "app-store/iphone-6.9",
      `${String(i + 1).padStart(2, "0")}-${s.file.replace(/^\d+-/, "")}`
    )
  )
await page.setViewportSize({ width: 1170, height: 900 })
await page.setContent(searchPreviewHtml(first3), { waitUntil: "networkidle" })
await page.screenshot({
  path: join(OUT, "app-store/search-result-preview.png"),
  fullPage: true,
})
console.log("✓ app-store/search-result-preview.png")

await browser.close()

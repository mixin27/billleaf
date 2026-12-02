# Store listing tools

Scripts for the App Store and Google Play listings. The listing copy, the
store-form answers and the generated images live in `internal/store/`
(git-ignored), because they name the company that publishes the app.

| Script          | What it does                                                                                                                                                        |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `seed-demo.mjs` | Fills an empty workspace with demo data (a design studio) through the API, with a workspace API key you create. For the App Review account and screenshots.         |
| `render.mjs`    | Turns 1080×2400 Android captures into framed, captioned screenshots for both stores, Play's feature graphic and icon, and a preview of the App Store search result. |

## Screenshots

1. Seed a workspace (`seed-demo.mjs`), add the books and payment methods in the app, and open it on an Android phone.
2. Capture each screen with `adb exec-out screencap -p > internal/store/raw/<name>.png`, using the names in `SHOTS` in `render.mjs` (`01-home.png`, `02-timer.png`, …).
3. `node apps/mobile/store/render.mjs [--badge light.svg --badge-dark dark.svg]` writes everything to `internal/store/assets/`.

Tablet captures (portrait Pixel Tablet emulator, 1600×2560) go in
`internal/store/raw/tablet/` with the same names.

| Output                                | Size                                             |
| ------------------------------------- | ------------------------------------------------ |
| App Store iPhone 6.9" / 6.3" / 6.5"   | 1320×2868 / 1206×2622 / 1284×2778                |
| App Store iPhone Duo                  | 1398×2034                                        |
| App Store iPad 13"                    | 2064×2752                                        |
| App Store Header / Search Results art | 3840×1646 / 3840×2560 (logo and phones, no text) |
| Google Play phone / 7" / 10" tablet   | 1080×1920 / 1200×1920 / 1600×2560                |
| Google Play feature graphic / icon    | 1024×500 / 512×512                               |

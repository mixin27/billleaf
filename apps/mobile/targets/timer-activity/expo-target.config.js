/**
 * The running timer as a Live Activity (Lock Screen and Dynamic Island).
 * Started, updated and ended by the app through modules/running-timer.
 * @type {import('@bacons/apple-targets/app.plugin').Config}
 */
module.exports = {
  type: "widget",
  name: "TimerActivity",
  displayName: "Billleaf timer",
  deploymentTarget: "16.4",
  bundleIdentifier: ".timeractivity",
  // Colours are in TimerActivity.swift (no asset catalog to keep in sync).
  frameworks: ["SwiftUI", "WidgetKit", "ActivityKit"],
}

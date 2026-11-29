import ActivityKit
import SwiftUI
import UIKit
import WidgetKit

@main
struct TimerActivityBundle: WidgetBundle {
  var body: some Widget {
    TimerLiveActivity()
  }
}

/** A colour with its dark-mode variant (the app's tokens: primary, out). */
private func dynamic(_ light: UInt32, _ dark: UInt32) -> Color {
  func ui(_ hex: UInt32) -> UIColor {
    UIColor(
      red: CGFloat((hex >> 16) & 0xFF) / 255,
      green: CGFloat((hex >> 8) & 0xFF) / 255,
      blue: CGFloat(hex & 0xFF) / 255,
      alpha: 1
    )
  }
  return Color(UIColor { $0.userInterfaceStyle == .dark ? ui(dark) : ui(light) })
}

private let brand = dynamic(0x15803D, 0x4ADE80)
private let stopTint = dynamic(0xB91C1C, 0xF87171)

/**
 * A clock that counts up from `start`, drawn and ticked by the system.
 * A timer text claims far more width than it shows, so it always gets a
 * fixed width (else a narrow slot shows "…").
 */
private func clock(_ start: Date, width: CGFloat) -> some View {
  // A counting-up interval always draws digits; `Text(date, style:
  // .timer)` turns into "<1 minute" on the Lock Screen. A week is far
  // more than any timer runs.
  Text(
    timerInterval: start...start.addingTimeInterval(7 * 24 * 3600),
    countsDown: false
  )
    .monospacedDigit()
    .lineLimit(1)
    .minimumScaleFactor(0.6)
    .multilineTextAlignment(.trailing)
    .frame(width: width, alignment: .trailing)
}

struct TimerLiveActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: TimerActivityAttributes.self) { context in
      LockScreenView(state: context.state)
        .widgetURL(URL(string: context.state.openUrl))
    } dynamicIsland: { context in
      let s = context.state
      return DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          Image(systemName: "timer")
            .font(.title2)
            .foregroundStyle(brand)
            .padding(.leading, 4)
        }
        DynamicIslandExpandedRegion(.trailing) {
          clock(s.startedAt, width: 96)
            .font(.title3.weight(.semibold))
            .foregroundStyle(brand)
            .padding(.trailing, 4)
        }
        DynamicIslandExpandedRegion(.center) {
          VStack(alignment: .leading, spacing: 2) {
            Text(s.title).font(.headline).lineLimit(1)
            Text(s.subtitle).font(.subheadline).foregroundStyle(.secondary)
              .lineLimit(1)
          }
          .frame(maxWidth: .infinity, alignment: .leading)
        }
        DynamicIslandExpandedRegion(.bottom) {
          StopLink(state: s).padding(.top, 4)
        }
      } compactLeading: {
        Image(systemName: "timer").foregroundStyle(brand)
      } compactTrailing: {
        clock(s.startedAt, width: 64)
          .foregroundStyle(brand)
      } minimal: {
        Image(systemName: "timer").foregroundStyle(brand)
      }
      .widgetURL(URL(string: s.openUrl))
      .keylineTint(brand)
    }
  }
}

struct LockScreenView: View {
  let state: TimerActivityAttributes.ContentState

  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      HStack(alignment: .center, spacing: 12) {
        Image(systemName: "timer")
          .font(.title2)
          .foregroundStyle(brand)
        VStack(alignment: .leading, spacing: 2) {
          // Hidden on a locked phone when the user wants that.
          Text(state.title).font(.headline).lineLimit(1).privacySensitive()
          Text(state.subtitle).font(.subheadline).foregroundStyle(.secondary)
            .lineLimit(1).privacySensitive()
        }
        Spacer(minLength: 8)
        clock(state.startedAt, width: 120)
          .font(.title2.weight(.semibold))
          .foregroundStyle(brand)
      }
      StopLink(state: state)
    }
    .padding(16)
  }
}

/** Opens the app at the stop link, which stops this timer (with Undo). */
struct StopLink: View {
  let state: TimerActivityAttributes.ContentState

  var body: some View {
    if let url = URL(string: state.stopUrl) {
      Link(destination: url) {
        Label(state.stopLabel, systemImage: "stop.fill")
          .font(.subheadline.weight(.semibold))
          .foregroundStyle(stopTint)
          .frame(maxWidth: .infinity)
          .padding(.vertical, 8)
          .background(stopTint.opacity(0.15), in: Capsule())
      }
    }
  }
}

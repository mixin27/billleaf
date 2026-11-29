import ActivityKit
import ExpoModulesCore

struct ShowOptions: Record {
  @Field var title: String = ""
  @Field var text: String = ""
  /** When the timer started, in ms since the epoch. */
  @Field var startedAt: Double = 0
  @Field var openUrl: String = ""
  @Field var stopUrl: String = ""
  @Field var stopLabel: String = "Stop"
}

/**
 * The running timer as a Live Activity on the Lock Screen and in the
 * Dynamic Island (targets/timer-activity draws it). The system ticks the
 * clock, so the app only starts, updates and ends it.
 */
public class RunningTimerModule: Module {
  public func definition() -> ModuleDefinition {
    Name("RunningTimer")

    /** Show or update it. False when Live Activities are off for the app. */
    Function("show") { (options: ShowOptions) -> Bool in
      Self.show(options)
    }

    Function("hide") {
      Self.endAll(except: nil)
    }
  }

  private static func show(_ o: ShowOptions) -> Bool {
    guard ActivityAuthorizationInfo().areActivitiesEnabled else { return false }
    let state = TimerActivityAttributes.ContentState(
      title: o.title,
      subtitle: o.text,
      startedAt: Date(timeIntervalSince1970: o.startedAt / 1000),
      openUrl: o.openUrl,
      stopUrl: o.stopUrl,
      stopLabel: o.stopLabel
    )
    let content = ActivityContent(state: state, staleDate: nil)

    if let current = Activity<TimerActivityAttributes>.activities.first {
      Task { await current.update(content) }
      endAll(except: current.id)
      return true
    }
    do {
      _ = try Activity.request(
        attributes: TimerActivityAttributes(),
        content: content,
        pushType: nil
      )
      return true
    } catch {
      return false
    }
  }

  /** End every timer activity (but `id`), removing it at once. */
  private static func endAll(except id: String?) {
    for activity in Activity<TimerActivityAttributes>.activities
    where activity.id != id {
      Task { await activity.end(nil, dismissalPolicy: .immediate) }
    }
  }
}

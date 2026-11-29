import ActivityKit
import Foundation

/**
 * What the running-timer Live Activity shows. The app (modules/running-timer)
 * and the widget (targets/timer-activity) each have a copy of this type:
 * keep the two identical.
 */
struct TimerActivityAttributes: ActivityAttributes {
  public struct ContentState: Codable, Hashable {
    var title: String
    var subtitle: String
    /** The clock counts up from here. */
    var startedAt: Date
    /** Opened by a tap on the activity. */
    var openUrl: String
    /** Opened by the Stop button. */
    var stopUrl: String
    var stopLabel: String
  }
}

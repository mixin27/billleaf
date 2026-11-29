package expo.modules.runningtimer

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

class ShowOptions : Record {
  @Field var title: String = ""
  @Field var text: String = ""
  /** When the timer started, in ms since the epoch: the clock counts from it. */
  @Field var startedAt: Double = 0.0
  /** Opened by a tap on the notification. */
  @Field var openUrl: String = ""
  /** Opened by the Stop button. */
  @Field var stopUrl: String = ""
  @Field var stopLabel: String = "Stop"
  /** Shown on the lock screen instead of the title, which may be private. */
  @Field var publicTitle: String = "Timer running"
  @Field var channelName: String = "Running timer"
  @Field var channelDescription: String = ""
  @Field var color: String? = null
}

/**
 * The running timer as an ongoing notification. Android draws the clock
 * itself (a chronometer counting from `startedAt`), so it keeps ticking
 * with the app closed and the app never has to update it.
 */
class RunningTimerModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("RunningTimer")

    /** Show or update it. False when notifications are off for the app. */
    Function("show") { options: ShowOptions -> show(options) }

    Function("hide") { NotificationManagerCompat.from(context).cancel(NOTIFICATION_ID) }
  }

  private fun show(o: ShowOptions): Boolean {
    val manager = NotificationManagerCompat.from(context)
    if (!manager.areNotificationsEnabled()) return false
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val channel = NotificationChannel(
        CHANNEL_ID,
        o.channelName,
        NotificationManager.IMPORTANCE_LOW
      ).apply {
        description = o.channelDescription
        setShowBadge(false)
      }
      context.getSystemService(NotificationManager::class.java)
        .createNotificationChannel(channel)
    }

    val lockScreen = base(o).setContentTitle(o.publicTitle).build()
    val notification = base(o)
      .setContentTitle(o.title)
      .setContentText(o.text)
      .setContentIntent(link(o.openUrl, REQUEST_OPEN))
      .addAction(0, o.stopLabel, link(o.stopUrl, REQUEST_STOP))
      .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
      .setPublicVersion(lockScreen)
      .build()

    return try {
      manager.notify(NOTIFICATION_ID, notification)
      true
    } catch (e: SecurityException) {
      false
    }
  }

  private fun base(o: ShowOptions): NotificationCompat.Builder {
    val b = NotificationCompat.Builder(context, CHANNEL_ID)
      .setSmallIcon(smallIcon())
      .setWhen(o.startedAt.toLong())
      .setShowWhen(true)
      .setUsesChronometer(true)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setSilent(true)
      .setCategory(NotificationCompat.CATEGORY_STOPWATCH)
      .setPriority(NotificationCompat.PRIORITY_LOW)
    o.color?.let { b.setColor(Color.parseColor(it)) }
    return b
  }

  /** Opens the app at a deep link (the app's own scheme). */
  private fun link(url: String, requestCode: Int): PendingIntent {
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url)).apply {
      setPackage(context.packageName)
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    }
    return PendingIntent.getActivity(
      context,
      requestCode,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
  }

  /** The monochrome icon expo-notifications installs, else the app icon. */
  private fun smallIcon(): Int {
    val id = context.resources.getIdentifier(
      "notification_icon",
      "drawable",
      context.packageName
    )
    return if (id != 0) id else context.applicationInfo.icon
  }

  companion object {
    const val CHANNEL_ID = "running-timer"
    const val NOTIFICATION_ID = 7301
    const val REQUEST_OPEN = 7301
    const val REQUEST_STOP = 7302
  }
}

package com.pizzicato.appicon

import android.app.Activity
import android.app.ActivityManager
import android.app.Application
import android.content.Context
import android.os.Build
import android.os.PowerManager
import android.util.Log
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Lets a person choose the icon of the app.
 *
 * Android closes an app when the entry it was opened from is switched off. So the home screen gets
 * the chosen icon when the person leaves the app, which is also when they look at it.
 */
class AppIconModule : Module() {
  private val app by lazy {
    appContext.reactContext?.applicationContext as? Application ?: throw Exceptions.ReactContextLost()
  }
  private val entries by lazy { LauncherEntries(app.packageManager, app.packageName) }
  private val notes by lazy { app.getSharedPreferences("app_icon", Context.MODE_PRIVATE) }
  private val screens = ScreenListener(::onPause, ::onStop)

  // It stays noted after the change. Every time the person leaves, the home screen is compared with
  // it, so a change that was cut short, by a restart of the phone for example, is made up for.
  private var chosen: String?
    get() = notes.getString("chosen", null)
    set(name) = notes.edit().putString("chosen", name).apply()

  // Whether the app has paused for a screen that it opened itself, such as a file picker.
  private var isCovered = false

  override fun definition() = ModuleDefinition {
    Name("PizzicatoAppIcon")

    OnCreate { app.registerActivityLifecycleCallbacks(screens) }

    OnDestroy { app.unregisterActivityLifecycleCallbacks(screens) }

    Function("getIcon") { chosen ?: entries.shown() }

    Function("setIcon") { name: String ->
      require(entries.has(name)) { "The app has no icon called $name." }
      chosen = name
    }
  }

  // Android counts a screen that the app opens as part of the app's task, on top of the app's own.
  // This has to be asked now: a share sheet is gone again when the app that was picked in it opens.
  // Where Android cannot say, the app counts as covered, and the change waits for another time.
  private fun onPause(activity: Activity) {
    if (chosen == null || activity !== appContext.currentActivity) return
    val tasks = activity.getSystemService(ActivityManager::class.java)?.appTasks.orEmpty()
    isCovered = tasks.any { task -> (runCatching { task.taskInfo?.numActivities }.getOrNull() ?: 2) > 1 }
  }

  private fun onStop(activity: Activity) {
    val name = chosen ?: return
    try {
      if (!hasLeft(activity) || entries.isOnly(name)) return
      entries.show(name)
      // From Android 10 on, Android closes the app a second later, even in front of a person who
      // has come back by then. So the app closes itself right away.
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && entries.isOnly(name)) activity.finishAndRemoveTask()
    } catch (e: Exception) {
      // The old icon stays, and Settings shows it as the current one.
      chosen = null
      Log.w("PizzicatoAppIcon", "The icon could not be changed", e)
    }
  }

  // The app's screen also stops behind a file picker, when the phone goes dark, and when Android
  // builds the screen anew. The person has not left the app then.
  private fun hasLeft(activity: Activity): Boolean =
    activity === appContext.currentActivity &&
      !isCovered &&
      !activity.isChangingConfigurations &&
      activity.getSystemService(PowerManager::class.java)?.isInteractive != false
}

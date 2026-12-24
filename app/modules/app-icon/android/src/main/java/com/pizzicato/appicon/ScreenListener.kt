package com.pizzicato.appicon

import android.app.Activity
import android.app.Application
import android.os.Bundle

/** Android tells everything about an app's screens. Only their pausing and stopping matter here. */
internal class ScreenListener(
  private val onPause: (Activity) -> Unit,
  private val onStop: (Activity) -> Unit
) : Application.ActivityLifecycleCallbacks {
  override fun onActivityPaused(activity: Activity) = onPause(activity)
  override fun onActivityStopped(activity: Activity) = onStop(activity)

  override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) = Unit
  override fun onActivityStarted(activity: Activity) = Unit
  override fun onActivityResumed(activity: Activity) = Unit
  override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) = Unit
  override fun onActivityDestroyed(activity: Activity) = Unit
}

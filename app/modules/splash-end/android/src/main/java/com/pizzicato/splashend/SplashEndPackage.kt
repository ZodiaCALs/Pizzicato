package com.pizzicato.splashend

import android.app.Activity
import android.content.Context
import android.os.Build
import android.os.Bundle
import expo.modules.core.interfaces.Package
import expo.modules.core.interfaces.ReactActivityLifecycleListener

/**
 * Leaves the end of the splash screen to Android, from Android 12 on.
 *
 * expo-splash-screen asks for the splash screen itself, to fade it out. A slow phone can take more
 * than two seconds to accept it on the first start. By then Android has begun to end it in its own
 * way, in which the app slides up into its place, and the late answer stops the app on the way:
 * until it is closed, everything stands up to 20 dp too low, and the keyboard covers that much of
 * the field above it.
 */
class SplashEndPackage : Package {
  override fun createReactActivityLifecycleListeners(activityContext: Context): List<ReactActivityLifecycleListener> =
    listOf(SplashEndListener())
}

private class SplashEndListener : ReactActivityLifecycleListener {
  // The library has asked just before this, and Android looks at it right after.
  override fun onCreate(activity: Activity, savedInstanceState: Bundle?) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) activity.splashScreen.clearOnExitAnimationListener()
  }
}

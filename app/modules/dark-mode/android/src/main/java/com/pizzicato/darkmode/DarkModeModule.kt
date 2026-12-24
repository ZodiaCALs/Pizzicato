package com.pizzicato.darkmode

import com.facebook.react.bridge.ReactContext
import com.facebook.react.modules.appearance.AppearanceModule
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Keeps the app's colors in step with dark mode.
 *
 * After a change of the text size, for example, Android builds the app's window anew. If dark mode
 * was switched as well, React Native does not notice, and the app goes on in the old colors. This
 * tells it every time the app comes to the front. It does nothing when it knows already.
 */
class DarkModeModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("PizzicatoDarkMode")

    OnActivityEntersForeground {
      appContext.currentActivity?.let { screen ->
        val react = appContext.reactContext as? ReactContext
        react?.getNativeModule(AppearanceModule::class.java)?.onConfigurationChanged(screen)
      }
    }
  }
}

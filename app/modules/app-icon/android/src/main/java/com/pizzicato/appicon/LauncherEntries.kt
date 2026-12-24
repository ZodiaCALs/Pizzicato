package com.pizzicato.appicon

import android.content.ComponentName
import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.content.pm.PackageManager.ComponentEnabledSetting
import android.os.Build

/**
 * The app's entries on the home screen. Android has no call for changing an app's icon. Instead,
 * the manifest holds one entry for every icon (plugins/withAppIcons.js writes them), all of them
 * open the same app, and exactly one is switched on.
 */
internal class LauncherEntries(private val packages: PackageManager, private val packageName: String) {
  private val prefix = "$packageName.icon."

  /** The name of the entry on the home screen, such as "face_gold_on_black". */
  fun shown(): String? = all().firstOrNull(::isOn)?.shortName

  fun has(name: String): Boolean = all().any { it.shortName == name }

  /** Whether this is the entry on the home screen, and the only one. */
  fun isOnly(name: String): Boolean = all().filter(::isOn).map { it.shortName } == listOf(name)

  /** Puts another entry on the home screen. The app keeps running. */
  fun show(name: String) {
    val (chosen, others) = all().partition { it.shortName == name }
    require(chosen.size == 1) { "The app has no icon called $name." }

    // Every entry is set, not only the two that change. A later version of the app may switch on
    // another entry by itself, and a phone that has made its choice must not end up with two.
    val changes = chosen.map { it.component to PackageManager.COMPONENT_ENABLED_STATE_ENABLED } +
      others.map { it.component to PackageManager.COMPONENT_ENABLED_STATE_DISABLED }

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      packages.setComponentEnabledSettings(
        changes.map { (entry, state) -> ComponentEnabledSetting(entry, state, PackageManager.DONT_KILL_APP) }
      )
    } else {
      // One by one, the new entry first, so that the app is never without one.
      changes.forEach { (entry, state) ->
        packages.setComponentEnabledSetting(entry, state, PackageManager.DONT_KILL_APP)
      }
    }
  }

  private fun all(): List<ActivityInfo> {
    val flags = PackageManager.GET_ACTIVITIES or PackageManager.MATCH_DISABLED_COMPONENTS
    val activities = packages.getPackageInfo(packageName, flags).activities.orEmpty()
    return activities.filter { it.name.startsWith(prefix) }
  }

  private fun isOn(entry: ActivityInfo): Boolean =
    when (packages.getComponentEnabledSetting(entry.component)) {
      PackageManager.COMPONENT_ENABLED_STATE_ENABLED -> true
      PackageManager.COMPONENT_ENABLED_STATE_DEFAULT -> entry.enabled // as the manifest says
      else -> false
    }

  private val ActivityInfo.component get() = ComponentName(packageName, name)
  private val ActivityInfo.shortName get() = name.removePrefix(prefix)
}

package com.pizzicato.language

import android.app.LocaleManager
import android.content.Context
import android.content.res.Resources
import android.os.Build
import android.os.LocaleList

/**
 * The language that a person has chosen for this app.
 *
 * From Android 13 on, the phone keeps it. It is then also in the phone's own settings, among the
 * languages of all apps, and can be changed there. Before that, the app has to keep it.
 */
internal class LanguageChoice(private val app: Context) {
  private val notes = app.getSharedPreferences("language", Context.MODE_PRIVATE)

  /** Null while the app follows the phone. */
  fun get(): String? {
    val noted = notes.getString("chosen", null)
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return noted
    if (noted != null) set(noted) // chosen before the phone got Android 13
    return app.getSystemService(LocaleManager::class.java).applicationLocales.get(0)?.toLanguageTag()
  }

  fun set(tag: String?) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
      notes.edit().putString("chosen", tag).apply()
    } else {
      app.getSystemService(LocaleManager::class.java).applicationLocales = LocaleList.forLanguageTags(tag)
      notes.edit().clear().apply()
    }
  }

  /** The languages of the phone, in the order in which its person has put them. */
  fun ofPhone(): List<String> {
    val locales = if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
      Resources.getSystem().configuration.locales
    } else {
      app.getSystemService(LocaleManager::class.java).systemLocales
    }
    return List(locales.size()) { locales[it].toLanguageTag() }
  }
}

package com.pizzicato.language

import android.content.ComponentCallbacks
import android.content.res.Configuration
import android.os.LocaleList
import java.util.Locale

/**
 * Draws Chinese characters in the way of the app's language.
 *
 * Chinese, Japanese and Korean write many characters a little differently, but they have the same
 * code. Android draws them as in the first of the process's languages. That is the phone's own, and
 * Android sets it again whenever something changes on the phone, such as dark mode.
 */
internal class LetterShapes : ComponentCallbacks {
  private var language: Locale? = null

  fun follow(tag: String) {
    language = Locale.forLanguageTag(tag)
    putFirst()
  }

  private fun putFirst() {
    val first = language ?: return
    val all = LocaleList.getDefault()
    val others = List(all.size()) { all[it] }.filter { it != first }
    LocaleList.setDefault(LocaleList(first, *others.toTypedArray()))
  }

  override fun onConfigurationChanged(newConfig: Configuration) = putFirst()

  @Deprecated("Android no longer calls it.")
  override fun onLowMemory() = Unit
}

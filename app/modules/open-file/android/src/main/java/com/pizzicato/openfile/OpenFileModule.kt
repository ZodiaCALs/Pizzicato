package com.pizzicato.openfile

import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Opens a file in an app that can show it.
 *
 * expo-file-system asks Android first whether there is such an app. But Android 13 can forget which
 * apps this one may know about, if it is installed while the phone is still starting, and then says
 * no to every file until the phone is started again. Opening one works all the same.
 */
class OpenFileModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("PizzicatoOpenFile")

    AsyncFunction("open") { contentUri: String, mimeType: String ->
      val show = Intent(Intent.ACTION_VIEW)
        .setDataAndTypeAndNormalize(Uri.parse(contentUri), mimeType)
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      try {
        appContext.throwingActivity.startActivity(show)
        true
      } catch (nobodyCan: ActivityNotFoundException) {
        false
      }
    }
  }
}

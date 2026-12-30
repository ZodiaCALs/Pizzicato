package com.pizzicato.appupdate

import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.security.MessageDigest
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Looks into a downloaded version of the app before it is handed to Android's installer: whether every byte has
 * arrived, whether it is really this app, which version it is, and who has signed it. Then opens the installer.
 *
 * No library that the app has can do this. Reading 30 MB into JavaScript only to add them up would be slow.
 */
class AppUpdateModule : Module() {
  private val packages: PackageManager
    get() = (appContext.reactContext ?: throw Exceptions.ReactContextLost()).packageManager

  override fun definition() = ModuleDefinition {
    Name("PizzicatoAppUpdate")

    AsyncFunction("look") Coroutine { path: String ->
      withContext(Dispatchers.IO) { mapOf("sha256" to sha256(File(path)), "app" to read(path)) }
    }

    // Not with the module for shared files: the installer needs a window of its own. Otherwise its last page would lie
    // on top of the new version when that is opened from the home screen.
    AsyncFunction("install") { contentUri: String ->
      val install = Intent(Intent.ACTION_VIEW)
        .setDataAndType(Uri.parse(contentUri), "application/vnd.android.package-archive")
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
      try {
        appContext.throwingActivity.startActivity(install)
        true
      } catch (nobodyCan: ActivityNotFoundException) {
        false
      }
    }
  }

  // GET_SIGNATURES is the old way to ask who has signed an app. It is the one that works for a file on every Android
  // version that the app runs on.
  @Suppress("DEPRECATION")
  private fun read(path: String): Map<String, Any?>? {
    val info = packages.getPackageArchiveInfo(path, PackageManager.GET_SIGNATURES) ?: return null
    val code = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) info.longVersionCode else info.versionCode.toLong()
    val there = signers(info)
    val here = signers(packages.getPackageInfo(appContext.reactContext!!.packageName, PackageManager.GET_SIGNATURES))
    return mapOf(
      "packageName" to info.packageName,
      "versionName" to info.versionName,
      "versionCode" to code.toDouble(),
      "isSameKey" to if (here == null || there == null) null else here == there
    )
  }

  @Suppress("DEPRECATION")
  private fun signers(info: PackageInfo) = info.signatures?.toSet()?.ifEmpty { null }

  private fun sha256(file: File): String {
    val digest = MessageDigest.getInstance("SHA-256")
    file.inputStream().use { input ->
      val buffer = ByteArray(1 shl 16)
      while (true) {
        val read = input.read(buffer)
        if (read < 0) break
        digest.update(buffer, 0, read)
      }
    }
    return digest.digest().joinToString("") { "%02x".format(it) }
  }
}

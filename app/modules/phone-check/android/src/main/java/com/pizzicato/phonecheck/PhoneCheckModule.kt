package com.pizzicato.phonecheck

import android.app.Activity
import android.app.KeyguardManager
import android.os.Build
import android.os.CancellationSignal
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Tells the answer of Android's page from those of other pages that the app opens. */
private const val PAGE = 7499

/**
 * Lets Android ask whether it is you: for your finger, your face, or else the phone's screen lock.
 *
 * expo-local-authentication loses the answer in two cases, and then the app stays locked. One is when
 * Android builds the app's window anew while it asks, as it does for another text size. The other is
 * a finger on Android 7 and 8: Android 17's SDK no longer has the class that reports it, so the build
 * removes the library's code for it as unused.
 */
class PhoneCheckModule : Module() {
  private val keyguard by lazy {
    val app = appContext.reactContext ?: throw Exceptions.ReactContextLost()
    app.getSystemService(KeyguardManager::class.java)
  }

  // Android 11 and later ask over the app. Before that, Android has a page of its own for it.
  private var endPrompt = CancellationSignal()
  private var page: Promise? = null

  override fun definition() = ModuleDefinition {
    Name("PizzicatoPhoneCheck")

    AsyncFunction("ask") { question: String, promise: Promise -> ask(question, promise) }.runOnQueue(Queues.MAIN)

    OnActivityResult { _, result ->
      if (result.requestCode == PAGE) leavePage(if (result.resultCode == Activity.RESULT_OK) "passed" else "dismissed")
    }

    // The page's answer comes before this. If there was none, there will not be one any more.
    OnActivityEntersForeground { leavePage("dismissed") }

    OnDestroy { endPrompt.cancel() }
  }

  private fun ask(question: String, promise: Promise) {
    val screen = appContext.currentActivity
    when {
      !keyguard.isDeviceSecure -> promise.resolve("noScreenLock")

      // The app has just been left, and it would ask over another one. Or the page is about to open.
      screen !is LifecycleOwner || screen.lifecycle.currentState != Lifecycle.State.RESUMED || page != null ->
        promise.resolve("dismissed")

      Build.VERSION.SDK_INT >= Build.VERSION_CODES.R -> {
        endPrompt.cancel()
        endPrompt = CancellationSignal()
        Prompt(screen.applicationContext, question, endPrompt, promise).show()
      }

      else -> {
        screen.startActivityForResult(keyguard.createConfirmDeviceCredentialIntent(question, null), PAGE)
        page = promise
      }
    }
  }

  private fun leavePage(answer: String) {
    page?.resolve(answer)
    page = null
  }
}

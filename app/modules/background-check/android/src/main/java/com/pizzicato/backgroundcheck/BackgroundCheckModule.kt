package com.pizzicato.backgroundcheck

import android.content.Context
import android.os.Build
import androidx.work.Constraints
import androidx.work.Data
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ListenableWorker
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequest
import androidx.work.WorkManager
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.TimeUnit

/**
 * Plans the background check on Android 7.
 *
 * There, expo-background-task 58 plans it without saying which app it is for. That check fails at
 * once, and no other follows. This puts one in its place that says it and runs the same code. Under
 * the library's own name for it there is only ever one, which the library then leaves alone. Of two
 * that end at the same moment, WorkManager 2.10 can forget one.
 */
class BackgroundCheckModule : Module() {
  private val context: Context
    get() = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("PizzicatoBackgroundCheck")

    Function("start") { minutes: Int ->
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) start(minutes.toLong())
    }

    Function("stop") { stop() }
  }

  private fun start(minutes: Long) {
    // The names of the class, the check and the value are the library's (tests/modules.test.ts looks after them).
    val worker = Class.forName("expo.modules.backgroundtask.BackgroundTaskWork").asSubclass(ListenableWorker::class.java)
    val check = PeriodicWorkRequest.Builder(worker, minutes, TimeUnit.MINUTES)
      .setInputData(Data.Builder().putString("appScopeKey", context.packageName).build())
      .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
      // Not now: the app is open and looks for news itself.
      .setInitialDelay(minutes, TimeUnit.MINUTES)
      .build()
    WorkManager.getInstance(context).enqueueUniquePeriodicWork(CHECK, ExistingPeriodicWorkPolicy.CANCEL_AND_REENQUEUE, check)
  }

  private fun stop() {
    WorkManager.getInstance(context).cancelUniqueWork(CHECK)
  }

  private companion object {
    const val CHECK = "EXPO_BACKGROUND_WORKER"
  }
}

package com.pizzicato.backgroundcheck

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.util.Log
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ProcessLifecycleOwner
import expo.modules.interfaces.taskManager.TaskServiceProviderHelper

/**
 * The check as Android knows it: a job that comes back every 15 minutes.
 *
 * What matters is its latest moment. A phone that lies there with its screen off wakes up for that,
 * but from Android 11 on not for the moment from which a job may start. The job of
 * expo-background-task has only the latter: on Android 14, 15 and 16 it still waited after 50 minutes.
 */
class CheckService : JobService() {
  override fun onStartJob(params: JobParameters): Boolean {
    // An open app looks for news itself. Not for React Native to say: when its JavaScript starts
    // again, it takes the app for open, even if the person has left it by then.
    if (ProcessLifecycleOwner.get().lifecycle.currentState == Lifecycle.State.RESUMED) return false
    val check = TaskServiceProviderHelper.getTaskServiceImpl(applicationContext)
      ?.getTaskConsumers(packageName)?.firstNotNullOfOrNull { it as? CheckTask }
    return check != null && check.start { jobFinished(params, false) }
  }

  // Android has cut it short, for example because the connection is gone. It is to try again.
  override fun onStopJob(params: JobParameters) = true

  internal companion object {
    private const val JOB = 15_000_015 // no other job of the app may have this number
    private const val EVERY = 15 * 60 * 1000L // Android allows no less
    private const val LAST = 5 * 60 * 1000L // nor here

    fun plan(context: Context) {
      try {
        val jobs = context.getSystemService(JobScheduler::class.java) ?: return
        val planned = jobs.getPendingJob(JOB)
        if (planned?.intervalMillis == EVERY && planned.flexMillis == LAST) return // Its 15 minutes would start anew.
        val check = JobInfo.Builder(JOB, ComponentName(context, CheckService::class.java))
          // In the last 5 of the 15 minutes. If it could come at any time, one that came at the very
          // end would be followed by the next one at once, and then by none for half an hour or more.
          .setPeriodic(EVERY, LAST)
          .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
          .setPersisted(true)
        jobs.schedule(check.build())
      } catch (e: RuntimeException) {
        // The app works without the check, and must not end because of it on a phone whose maker has changed this part of Android.
        Log.w("PizzicatoBackgroundCheck", "The check could not be planned", e)
      }
    }

    fun cancel(context: Context) {
      context.getSystemService(JobScheduler::class.java)?.cancel(JOB)
    }
  }
}

package com.pizzicato.backgroundcheck

import android.content.Context
import expo.modules.core.interfaces.DoNotStrip
import expo.modules.interfaces.taskManager.TaskConsumer
import expo.modules.interfaces.taskManager.TaskExecutionCallback
import expo.modules.interfaces.taskManager.TaskInterface
import expo.modules.interfaces.taskManager.TaskManagerUtilsInterface

/**
 * The check as expo-task-manager knows it: a task in the app's JavaScript, which it can run without
 * opening the app. It remembers the name of this class and makes one whenever the app starts.
 */
@DoNotStrip
class CheckTask @DoNotStrip constructor(context: Context?, utils: TaskManagerUtilsInterface?) : TaskConsumer(context, utils) {
  private var task: TaskInterface? = null

  override fun taskType() = "pizzicato-background-check"

  override fun didRegister(task: TaskInterface) {
    this.task = task
    context?.let { CheckService.plan(it) }
  }

  override fun didUnregister() {
    task = null
    context?.let { CheckService.cancel(it) }
  }

  /** Whether there is something to run. If so, it calls back at the end. */
  fun start(whenDone: TaskExecutionCallback): Boolean {
    val task = task ?: return false
    task.execute(null, null, whenDone)
    return true
  }
}

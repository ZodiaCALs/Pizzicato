package com.pizzicato.backgroundcheck

import expo.modules.interfaces.taskManager.TaskManagerInterface
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Has a task of the app run every 15 minutes or so while the app is closed. */
class BackgroundCheckModule : Module() {
  private val tasks by lazy { requireNotNull(appContext.legacyModule<TaskManagerInterface>()) { "expo-task-manager is missing." } }

  override fun definition() = ModuleDefinition {
    Name("PizzicatoBackgroundCheck")

    AsyncFunction("start") { task: String ->
      tasks.registerTask(task, CheckTask::class.java, emptyMap<String, Any>())
      // Once more, for an app that was stopped in the phone's settings and opened again so fast that
      // Android had not cleared its job away yet when the app started.
      CheckService.plan(appContext.reactContext ?: throw Exceptions.ReactContextLost())
    }

    AsyncFunction("stop") { task: String -> tasks.unregisterTask(task, CheckTask::class.java) }
  }
}

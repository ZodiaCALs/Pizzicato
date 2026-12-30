package com.pizzicato.calendar

import android.content.ActivityNotFoundException
import android.content.Intent
import android.provider.CalendarContract
import android.provider.CalendarContract.Events
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

/**
 * Hands an event to the phone's calendar app, where the person looks at it and saves it.
 *
 * So Pizzicato needs no permission for the calendar, and cannot read it. expo-calendar would ask for both.
 */
class CalendarModule : Module() {
  class Event : Record {
    @Field val title = ""
    @Field val begins = 0.0
    @Field val ends = 0.0
    @Field val place: String? = null
    @Field val notes: String? = null
  }

  override fun definition() = ModuleDefinition {
    Name("PizzicatoCalendar")

    AsyncFunction("add") { event: Event ->
      val insert = Intent(Intent.ACTION_INSERT).setData(Events.CONTENT_URI)
      // Some calendars only know the older way to ask for a new event.
      val edit = Intent(Intent.ACTION_EDIT).setType("vnd.android.cursor.item/event")
      listOf(insert, edit).any { open(it, event) }
    }
  }

  private fun open(intent: Intent, event: Event): Boolean {
    intent
      .putExtra(Events.TITLE, event.title)
      .putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, event.begins.toLong())
      .putExtra(CalendarContract.EXTRA_EVENT_END_TIME, event.ends.toLong())
      .putExtra(Events.EVENT_LOCATION, event.place)
      .putExtra(Events.DESCRIPTION, event.notes)
    return try {
      appContext.throwingActivity.startActivity(intent)
      true
    } catch (nobodyCan: ActivityNotFoundException) {
      false
    }
  }
}

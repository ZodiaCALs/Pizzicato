package com.pizzicato.timezone

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.TimeZone

/**
 * Says which time zone the phone is in, and what its clock shows.
 *
 * JavaScript can find out the first by itself, but it loads its calendars for that. This can take
 * 60 ms, and the app has to know as soon as it starts. The second it gets wrong when the phone has
 * moved to another time zone since it started.
 */
class TimeZoneModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("PizzicatoTimeZone")

    Function("current") { TimeZone.getDefault().id }

    Function("offset") { ms: Double -> TimeZone.getDefault().getOffset(ms.toLong()) / 60_000 }
  }
}

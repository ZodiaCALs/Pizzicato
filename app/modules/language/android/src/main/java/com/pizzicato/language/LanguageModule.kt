package com.pizzicato.language

import android.icu.text.TimeZoneNames
import android.icu.util.TimeZone
import android.icu.util.ULocale
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Says which language the app should be in, lets a person choose another, and tells Android about it. */
class LanguageModule : Module() {
  private val app by lazy { appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost() }
  private val choice by lazy { LanguageChoice(app) }
  private val shapes = LetterShapes()

  override fun definition() = ModuleDefinition {
    Name("PizzicatoLanguage")

    OnCreate { app.registerComponentCallbacks(shapes) }

    OnDestroy { app.unregisterComponentCallbacks(shapes) }

    Function("languages") { listOfNotNull(choice.get()) + choice.ofPhone() }

    Function("chosen") { choice.get() }

    Function("choose") { tag: String? -> choice.set(tag) }

    Function("draw") { tag: String -> shapes.follow(tag) }

    Function("cityOf") { zone: String, tag: String ->
      // Some zones have several names, and Android knows the city under one of them only.
      TimeZoneNames.getInstance(ULocale.forLanguageTag(tag)).getExemplarLocationName(TimeZone.getCanonicalID(zone) ?: zone)
    }
  }
}

package com.pizzicato.placelookup

import android.location.Address
import android.location.Geocoder
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.Locale
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Finds places by name, and what is at a position, with the lookup that the phone brings along: Google's on most
 * phones, that of the phone's maker in China. Some phones have none.
 *
 * expo-location has this too, but asks for the person's location first, and gives no names for what it finds.
 */
class PlaceLookupModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("PizzicatoPlaceLookup")

    AsyncFunction("search") Coroutine { text: String, language: String ->
      ask(language) { it.getFromLocationName(text, 8) }
    }

    AsyncFunction("at") Coroutine { latitude: Double, longitude: Double, language: String ->
      ask(language) { it.getFromLocation(latitude, longitude, 1) }
    }
  }

  // Both questions wait for a server, for as long as that takes. All of Expo's modules share one thread, and so do the
  // app's requests to its own server, so this must not wait there.
  private suspend fun ask(language: String, question: (Geocoder) -> List<Address>?) = withContext(Dispatchers.IO) {
    val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
    val found = if (Geocoder.isPresent()) question(Geocoder(context, Locale.forLanguageTag(language))) else null
    found.orEmpty().map {
      mapOf(
        "name" to it.featureName,
        "streetNumber" to it.subThoroughfare,
        "street" to it.thoroughfare,
        "district" to it.subLocality,
        "city" to it.locality,
        "subregion" to it.subAdminArea,
        "region" to it.adminArea,
        "postalCode" to it.postalCode,
        "country" to it.countryName,
        "countryCode" to it.countryCode,
        "latitude" to it.latitude,
        "longitude" to it.longitude
      )
    }
  }
}

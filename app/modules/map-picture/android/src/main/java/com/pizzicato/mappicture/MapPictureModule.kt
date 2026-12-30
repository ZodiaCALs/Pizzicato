package com.pizzicato.mappicture

import android.content.Context
import android.graphics.Bitmap
import android.os.Handler
import android.os.Looper
import android.util.Base64
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import java.io.ByteArrayOutputStream
import kotlin.concurrent.thread
import org.maplibre.android.MapLibre
import org.maplibre.android.camera.CameraPosition
import org.maplibre.android.geometry.LatLng
import org.maplibre.android.maps.Style
import org.maplibre.android.snapshotter.MapSnapshotter
import org.maplibre.android.storage.FileSource

private const val PATIENCE = 20_000L

/**
 * Draws a still picture of a map. For a place on a page, that is much lighter than a map that can be moved.
 *
 * The map library has this as well, but it crashes when no map was shown before, and never answers without a connection.
 */
class MapPictureModule : Module() {
  class Request : Record {
    @Field val style = ""
    @Field val latitude = 0.0
    @Field val longitude = 0.0
    @Field val zoom = 15.0
    @Field val width = 0
    @Field val height = 0
  }

  private val main = Handler(Looper.getMainLooper())
  private val running = mutableSetOf<MapSnapshotter>() // one that nobody holds on to would end early

  override fun definition() = ModuleDefinition {
    Name("PizzicatoMapPicture")

    AsyncFunction("draw") { request: Request, promise: Promise ->
      draw(appContext.reactContext ?: throw Exceptions.ReactContextLost(), request, promise)
    }.runOnQueue(Queues.MAIN)

    OnDestroy { main.post { running.toList().forEach { end(it) } } }
  }

  private fun draw(context: Context, request: Request, promise: Promise) {
    MapLibre.getInstance(context)
    FileSource.getInstance(context).activate() // without a map on the screen, it would load nothing
    val camera = CameraPosition.Builder().target(LatLng(request.latitude, request.longitude)).zoom(request.zoom).build()
    val options = MapSnapshotter.Options(request.width, request.height)
      .withPixelRatio(context.resources.displayMetrics.density)
      .withCameraPosition(camera)
      .withStyleBuilder(Style.Builder().fromJson(request.style))
      .withLogo(false)
      .withAttribution(false) // the app writes it itself
    val snapshotter = MapSnapshotter(context, options)
    running += snapshotter
    val giveUp = Runnable { if (end(snapshotter)) promise.reject(CodedException("The map did not load in time.")) }
    main.postDelayed(giveUp, PATIENCE)
    snapshotter.start(
      { picture ->
        main.removeCallbacks(giveUp)
        end(snapshotter, isDone = true)
        thread { promise.resolve(encoded(picture.bitmap)) }
      },
      { error ->
        main.removeCallbacks(giveUp)
        if (end(snapshotter)) promise.reject(CodedException(error))
      }
    )
  }

  private fun end(snapshotter: MapSnapshotter, isDone: Boolean = false): Boolean {
    if (!running.remove(snapshotter)) return false
    if (!isDone) snapshotter.cancel()
    appContext.reactContext?.let { FileSource.getInstance(it).deactivate() }
    return true
  }

  // Only in memory: where somebody is does not belong into a file.
  private fun encoded(bitmap: Bitmap): String {
    val bytes = ByteArrayOutputStream()
    bitmap.compress(Bitmap.CompressFormat.JPEG, 88, bytes)
    return "data:image/jpeg;base64," + Base64.encodeToString(bytes.toByteArray(), Base64.NO_WRAP)
  }
}

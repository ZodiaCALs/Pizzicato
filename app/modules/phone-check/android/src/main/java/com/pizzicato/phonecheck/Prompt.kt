package com.pizzicato.phonecheck

import android.content.Context
import android.hardware.biometrics.BiometricManager.Authenticators.BIOMETRIC_WEAK
import android.hardware.biometrics.BiometricManager.Authenticators.DEVICE_CREDENTIAL
import android.hardware.biometrics.BiometricPrompt
import android.os.Build
import android.os.CancellationSignal
import androidx.annotation.RequiresApi
import expo.modules.kotlin.Promise

/** The question as Android 11 and later ask it. It stays when Android builds the app's window anew. */
@RequiresApi(Build.VERSION_CODES.R)
internal class Prompt(
  private val app: Context,
  private val question: String,
  private val end: CancellationSignal,
  private val promise: Promise
) : BiometricPrompt.AuthenticationCallback() {
  private var accepted = BIOMETRIC_WEAK or DEVICE_CREDENTIAL

  fun show() {
    BiometricPrompt.Builder(app)
      .setTitle(question)
      .setAllowedAuthenticators(accepted)
      .setConfirmationRequired(false)
      .build()
      .authenticate(end, app.mainExecutor, this)
  }

  override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult?) = promise.resolve("passed")

  override fun onAuthenticationError(errorCode: Int, errString: CharSequence?) {
    when (errorCode) {
      BiometricPrompt.BIOMETRIC_ERROR_USER_CANCELED,
      BiometricPrompt.BIOMETRIC_ERROR_CANCELED,
      BiometricPrompt.BIOMETRIC_ERROR_TIMEOUT -> promise.resolve("dismissed")

      BiometricPrompt.BIOMETRIC_ERROR_LOCKOUT,
      BiometricPrompt.BIOMETRIC_ERROR_LOCKOUT_PERMANENT -> promise.resolve("tooManyAttempts")

      BiometricPrompt.BIOMETRIC_ERROR_NO_DEVICE_CREDENTIAL -> promise.resolve("noScreenLock")

      else -> if (accepted == DEVICE_CREDENTIAL) promise.resolve("failed") else askForScreenLock()
    }
  }

  // Something is wrong with the sensor. That must not keep anyone out of the app.
  private fun askForScreenLock() {
    accepted = DEVICE_CREDENTIAL
    show()
  }
}

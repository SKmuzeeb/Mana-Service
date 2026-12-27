package com.manaservices.shell

import android.os.Bundle
import android.os.Handler
import android.os.Looper
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultReactActivityDelegate

class MainActivity : ReactActivity() {
  companion object {
    /** Only then may the ringing page be opened directly. */
    @JvmField @Volatile var visible = false
    /** The first screen has drawn, so the logo can go. */
    @JvmField @Volatile var drawn = false
  }

  override fun getMainComponentName(): String = "Homiwell"
  override fun createReactActivityDelegate(): ReactActivityDelegate = DefaultReactActivityDelegate(this, mainComponentName)

  override fun onCreate(saved: Bundle?) {
    val splash = installSplashScreen()
    // The screens are rebuilt by React Native. Letting Android restore them as well crashes the app.
    super.onCreate(null)
    splash.setKeepOnScreenCondition { !drawn }
    Handler(Looper.getMainLooper()).postDelayed({ drawn = true }, 5000)
  }
  override fun onResume() { super.onResume(); visible = true; PhoneModule.tell("phone", null) }
  override fun onPause() { super.onPause(); visible = false }
}

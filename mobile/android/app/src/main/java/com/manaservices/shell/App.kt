package com.manaservices.shell

import android.app.Application
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions

/** Starts React Native, and connects to Firebase, which wakes the app for new jobs and news. A build without the Firebase settings works, but only while it is open. */
class App : Application(), ReactApplication {
  companion object {
    @JvmField val PUSH = BuildConfig.FCM_APP_ID.isNotEmpty()
    @JvmField val RINGS = BuildConfig.FLAVOR != "customer"
    /** Where the lock screen asks and answers. A delivery person rings for a job, and a stall for an order. */
    @JvmField val RING_PATH = if (BuildConfig.FLAVOR == "stall") "/owner/ringing/" else "/provider/ringing/"
  }

  override val reactHost: ReactHost by lazy {
    getDefaultReactHost(context = applicationContext, packageList = PackageList(this).packages.apply { add(PhonePackage()) })
  }

  override fun onCreate() {
    super.onCreate()
    Alerts.channels(this)
    if (PUSH) FirebaseApp.initializeApp(this, FirebaseOptions.Builder().setProjectId(BuildConfig.FCM_PROJECT).setApplicationId(BuildConfig.FCM_APP_ID).setApiKey(BuildConfig.FCM_API_KEY).setGcmSenderId(BuildConfig.FCM_SENDER).build())
    Thread { Updater.tidy(this) }.start()
    loadReactNative(this)
  }
}

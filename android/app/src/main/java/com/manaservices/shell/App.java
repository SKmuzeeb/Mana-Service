package com.manaservices.shell;

import android.app.Application;
import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;

/** Connects the app to Firebase, which wakes it for new jobs and news. A build without the settings works, but only while it is open. */
public class App extends Application {
    static final boolean PUSH = !BuildConfig.FCM_APP_ID.isEmpty();
    static final boolean RINGS = "provider".equals(BuildConfig.FLAVOR);

    @Override public void onCreate() {
        super.onCreate();
        Alerts.channels(this);
        if (PUSH) FirebaseApp.initializeApp(this, new FirebaseOptions.Builder().setProjectId(BuildConfig.FCM_PROJECT).setApplicationId(BuildConfig.FCM_APP_ID).setApiKey(BuildConfig.FCM_API_KEY).setGcmSenderId(BuildConfig.FCM_SENDER).build());
    }
}

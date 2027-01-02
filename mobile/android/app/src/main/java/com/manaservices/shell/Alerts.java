package com.manaservices.shell;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

/** Ordinary notifications, and what the phone allows. */
final class Alerts {
    static final String NEWS = "news", JOBS = "jobs";
    private Alerts() {}

    static void channels(Context c) {
        NotificationManager m = c.getSystemService(NotificationManager.class);
        m.createNotificationChannel(new NotificationChannel(NEWS, c.getString(R.string.channel_news), NotificationManager.IMPORTANCE_HIGH));
        if (!App.RINGS) return;
        NotificationChannel jobs = new NotificationChannel(JOBS, c.getString(R.string.channel_jobs), NotificationManager.IMPORTANCE_HIGH);
        jobs.setSound(null, null); // RingService plays the sound, because it must not stop by itself
        jobs.enableVibration(false);
        jobs.setLockscreenVisibility(android.app.Notification.VISIBILITY_PUBLIC);
        m.createNotificationChannel(jobs);
    }
    static boolean allowed(Context c) { return NotificationManagerCompat.from(c).areNotificationsEnabled(); }
    static boolean fullScreen(Context c) { return !App.RINGS || Build.VERSION.SDK_INT < 34 || c.getSystemService(NotificationManager.class).canUseFullScreenIntent(); }

    /** `link` is the id of a booking or job. Tapping opens its page. */
    static void news(Context c, String id, String title, String body, String link) {
        if (title == null || title.isEmpty() || (Build.VERSION.SDK_INT >= 33 && c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)) return;
        NotificationCompat.Builder n = new NotificationCompat.Builder(c, NEWS).setSmallIcon(R.drawable.ic_bell).setColor(c.getColor(R.color.brand)).setContentTitle(title).setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_HIGH).setDefaults(NotificationCompat.DEFAULT_ALL).setContentIntent(PendingIntent.getActivity(c, id.hashCode(), page(c, link), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        if (body != null && !body.isEmpty()) n.setContentText(body).setStyle(new NotificationCompat.BigTextStyle().bigText(body));
        NotificationManagerCompat.from(c).notify(id, 1, n.build());
    }
    static Intent page(Context c, String link) {
        Intent i = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        if (PhoneModule.isId(link) || "wallet".equals(link)) i.setAction(Intent.ACTION_VIEW).setData(Uri.parse(BuildConfig.APPLICATION_ID + "://open/" + link)); // the app opens this booking, this job or the wallet
        return i;
    }
}

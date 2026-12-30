package com.manaservices.shell;

import android.app.Notification;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.location.Location;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.util.Log;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Rings and vibrates without a break until every job is answered here, or is taken or cancelled elsewhere. */
public class RingService extends Service {
    private static final String TAG = "Ring", YES = "yes", NO = "no", BACK = "back";
    private static final int NOTE = 7, CHECK = 5000;
    /** Touched only on the main thread. */
    private static final Map<String, Job> jobs = new LinkedHashMap<>();
    private static final Map<String, Bitmap> photos = new HashMap<>();
    private static final List<String> over = new ArrayList<>();
    private static final Handler main = new Handler(Looper.getMainLooper());
    private static final ExecutorService net = Executors.newSingleThreadExecutor();
    static RingService running;
    private static Context home; // the app itself, never a page
    static Runnable screen; // redraws the ringing page while it is open
    private MediaPlayer sound;
    private PowerManager.WakeLock awake;
    private final Runnable check = this::check;
    /** Heard on silent too, like an alarm. */
    private static final AudioAttributes HOW = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
    /** Android stops a vibration when the screen goes dark, so it starts again. */
    private final BroadcastReceiver dark = new BroadcastReceiver() { @Override public void onReceive(Context c, Intent i) { main.postDelayed(() -> { if (sound != null) buzz(); }, 500); } };
    private float level;
    /** The chime starts softly and reaches full volume in about five seconds. */
    private final Runnable rise = this::rise;

    /** Null until it has arrived. */
    static Bitmap photo(Job j) { return photos.get(j.id()); }
    static List<Job> waiting() { return new ArrayList<>(jobs.values()); }
    static void ring(Context c, Job j) {
        Context app = home = c.getApplicationContext();
        main.post(() -> {
            if (!PhoneModule.isId(j.id()) || j.key().isEmpty() || over.contains(j.id()) || jobs.containsKey(j.id())) return;
            jobs.put(j.id(), j);
            if (!j.photo().isEmpty()) new Thread(() -> { Bitmap p = Server.photo(j.photo()); if (p != null) main.post(() -> { if (jobs.containsKey(j.id())) { photos.put(j.id(), p); if (screen != null) screen.run(); } }); }).start();
            try { ContextCompat.startForegroundService(app, new Intent(app, RingService.class)); }
            catch (RuntimeException e) { Log.w(TAG, "The phone did not let the app ring", e); jobs.remove(j.id()); Alerts.news(app, j.id(), Lang.in(app).getString(R.string.new_job), j.service() + ", " + j.when(), null); }
        });
    }
    /** The job is answered or gone. Remembered for a while, because a late message must not ring again. */
    static void drop(String id) {
        main.post(() -> {
            if (!over.contains(id)) over.add(id);
            if (over.size() > 100) over.remove(0);
            photos.remove(id);
            if (jobs.remove(id) != null) changed();
        });
    }
    static void dropAll() { main.post(() -> { for (Job j : waiting()) drop(j.id()); }); }
    private static void changed() {
        if (screen != null) screen.run();
        if (running == null) return;
        if (jobs.isEmpty()) running.quiet(); else running.show();
    }
    /** `more` is the booking when it went well, and otherwise the reason. */
    interface Answered { void done(int code, String more); }
    static void answer(String id, boolean accept, Answered then) {
        Job j = jobs.get(id);
        if (j == null) { then.done(409, null); return; }
        // The app may have been closed since they travelled, so the answer says where they are, if they share that.
        if (accept && "1".equals(home.getSharedPreferences("app", Context.MODE_PRIVATE).getString("near", null))) main.post(() -> Here.find(home, 4000, 900_000, l -> send(j, true, l, then)));
        else send(j, accept, null, then);
    }
    private static void send(Job j, boolean accept, Location at, Answered then) {
        String spot = at == null ? "" : ",\"latitude\":" + at.getLatitude() + ",\"longitude\":" + at.getLongitude();
        net.execute(() -> {
            Server.Reply r = Server.post(App.RING_PATH + j.id() + "/answer", "{\"key\":\"" + j.key() + "\",\"accept\":" + accept + spot + "}");
            main.post(() -> { if (r.code() >= 200 && r.code() < 500 && r.code() != 429) drop(j.id()); then.done(r.code(), r.code() == 200 ? r.field("bookingId") : r.why()); });
        });
    }

    @Override protected void attachBaseContext(Context c) { super.attachBaseContext(Lang.in(c)); }
    @Override public void onCreate() { super.onCreate(); running = this; }
    @Override public IBinder onBind(Intent i) { return null; }
    @Override public int onStartCommand(Intent i, int flags, int startId) {
        String does = i == null ? null : i.getAction(), id = i == null ? null : i.getStringExtra("id");
        show(); // Android requires this at once, even when there is nothing left to ring for
        if (jobs.isEmpty()) { quiet(); return START_NOT_STICKY; }
        if (NO.equals(does)) answer(id, false, (code, b) -> {});
        else if (!BACK.equals(does)) loud();
        return START_NOT_STICKY;
    }
    private PendingIntent does(String what, Job j) { return PendingIntent.getService(this, (what + j.id()).hashCode(), new Intent(this, RingService.class).setAction(what).putExtra("id", j.id()), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT); }
    private Notification note() {
        Intent open = new Intent(this, RingActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent full = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        NotificationCompat.Builder n = new NotificationCompat.Builder(this, Alerts.JOBS).setSmallIcon(R.drawable.ic_bell).setColor(getColor(R.color.brand)).setContentTitle(getString(R.string.new_job))
            .setCategory(NotificationCompat.CATEGORY_CALL).setPriority(NotificationCompat.PRIORITY_MAX).setVisibility(NotificationCompat.VISIBILITY_PUBLIC).setOngoing(true).setContentIntent(full).setFullScreenIntent(full, true)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE);
        if (jobs.isEmpty()) return n.build();
        Job j = jobs.values().iterator().next();
        String text = j.when() + (j.place().isEmpty() ? "" : "\n" + j.place()) + (j.price().isEmpty() ? "" : "\n" + j.price());
        return n.setContentTitle(getString(R.string.new_job) + ": " + j.service()).setContentText(j.when()).setStyle(new NotificationCompat.BigTextStyle().bigText(text))
            .setDeleteIntent(does(BACK, j)) // swiping it away is not an answer, so it comes back
            .addAction(0, getString(R.string.decline), does(NO, j)).addAction(0, getString(R.string.accept), PendingIntent.getActivity(this, 1, new Intent(open).setAction(YES).putExtra("id", j.id()), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT)).build();
    }
    private void show() {
        try { ServiceCompat.startForeground(this, NOTE, note(), Build.VERSION.SDK_INT >= 29 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK : 0); }
        catch (RuntimeException e) { Log.w(TAG, "Could not show the job", e); stopSelf(); }
    }
    private void loud() {
        if (awake == null) { awake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "seva:ring"); awake.acquire(60 * 60_000L); }
        if (sound == null) {
            sound = MediaPlayer.create(this, R.raw.ring, HOW, 0);
            if (sound != null) { sound.setLooping(true); level = 0.55f; sound.setVolume(level, level); sound.start(); main.postDelayed(rise, 1600); }
            buzz();
            if (sound != null) ContextCompat.registerReceiver(this, dark, new IntentFilter(Intent.ACTION_SCREEN_OFF), ContextCompat.RECEIVER_NOT_EXPORTED);
        }
        main.removeCallbacks(check); main.postDelayed(check, CHECK);
        // With the app on screen Android shows only a small notification, so the ringing page is opened here.
        if (MainActivity.visible) startActivity(new Intent(this, RingActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP));
    }
    /** Asks our server whether each job is still free, in case the message to stop did not arrive. */
    private void check() {
        for (Job j : waiting()) net.execute(() -> {
            Server.Reply r = Server.post(App.RING_PATH + j.id(), "{\"key\":\"" + j.key() + "\"}");
            if (r.code() == 404 || "false".equals(r.field("ringing"))) drop(j.id());
        });
        main.postDelayed(check, CHECK);
    }
    /** Two buzzes with each round of the chime. */
    private void buzz() { Vibrator v = getSystemService(Vibrator.class); if (v != null) v.vibrate(VibrationEffect.createWaveform(new long[] { 0, 400, 200, 400, 2200 }, 0), HOW); }
    private void rise() {
        if (sound == null || level >= 1) return;
        level = Math.min(1, level + 0.15f); sound.setVolume(level, level);
        main.postDelayed(rise, 1600);
    }
    private void quiet() {
        main.removeCallbacks(check); main.removeCallbacks(rise);
        if (sound != null) { sound.release(); sound = null; unregisterReceiver(dark); Vibrator v = getSystemService(Vibrator.class); if (v != null) v.cancel(); }
        if (awake != null) { if (awake.isHeld()) awake.release(); awake = null; }
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
        stopSelf();
    }
    @Override public void onDestroy() { quiet(); running = null; super.onDestroy(); }
}

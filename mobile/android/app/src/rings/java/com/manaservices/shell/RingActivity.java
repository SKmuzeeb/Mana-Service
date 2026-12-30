package com.manaservices.shell;

import android.animation.ObjectAnimator;
import android.animation.PropertyValuesHolder;
import android.animation.ValueAnimator;
import android.app.KeyguardManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.widget.ImageView;
import android.widget.TextView;
import android.widget.Toast;
import androidx.activity.ComponentActivity;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.SystemBarStyle;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import java.util.List;

/** The ringing page. Shown over the lock screen, and closed only by an answer or when the job is gone. */
public class RingActivity extends ComponentActivity {
    private Job job;
    private boolean busy;
    private final Runnable redraw = this::draw;

    @Override protected void attachBaseContext(Context c) { super.attachBaseContext(Lang.in(c)); }
    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        if (Build.VERSION.SDK_INT >= 27) { setShowWhenLocked(true); setTurnScreenOn(true); }
        else getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        EdgeToEdge.enable(this, SystemBarStyle.dark(0), SystemBarStyle.dark(0));
        setContentView(R.layout.ring); Lang.fonts(findViewById(R.id.ring));
        ViewCompat.setOnApplyWindowInsetsListener(findViewById(R.id.ring), (v, insets) -> { Insets i = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()); v.setPadding(i.left, 0, i.right, i.bottom); return WindowInsetsCompat.CONSUMED; });
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) { @Override public void handleOnBackPressed() { Toast.makeText(RingActivity.this, R.string.answer_first, Toast.LENGTH_SHORT).show(); } });
        findViewById(R.id.accept).setOnClickListener(v -> answer(true));
        findViewById(R.id.decline).setOnClickListener(v -> answer(false));
        swing();
        RingService.screen = redraw;
        draw(); accepted(getIntent());
    }
    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); draw(); accepted(i); }
    /** "Accept" on the notification itself. */
    private void accepted(Intent i) { if ("yes".equals(i.getAction()) && job != null && job.id().equals(i.getStringExtra("id"))) { i.setAction(null); answer(true); } }

    private void draw() {
        List<Job> all = RingService.waiting();
        if (all.isEmpty()) { if (!busy) finish(); return; }
        if (busy && job != null) return;
        job = all.get(0);
        Bitmap photo = RingService.photo(job); ImageView p = findViewById(R.id.photo);
        if (photo != null) p.setImageBitmap(photo); else p.setImageResource(R.drawable.ring_photo);
        text(R.id.service, job.service()); line(R.id.when, job.when()); line(R.id.place, job.place()); text(R.id.price, job.price());
        text(R.id.distance, job.distance().isEmpty() ? "" : getString(R.string.away, job.distance()));
        text(R.id.more, all.size() > 1 ? getString(R.string.more_jobs, all.size()) : "");
    }
    private void text(int id, String s) { TextView v = findViewById(id); v.setText(s); v.setVisibility(s.isEmpty() ? View.GONE : View.VISIBLE); }
    /** A line with its small picture, which goes too when there is nothing to say. */
    private void line(int id, String s) { text(id, s); ((View) findViewById(id).getParent()).setVisibility(s.isEmpty() ? View.GONE : View.VISIBLE); }
    /** The bell swings and the light around it grows, as long as the page is open. */
    private void swing() {
        View bell = findViewById(R.id.bell), glow = findViewById(R.id.glow);
        ObjectAnimator turn = ObjectAnimator.ofFloat(bell, View.ROTATION, 0, 14, -12, 9, -6, 3, 0, 0, 0); turn.setDuration(1800); turn.setRepeatCount(ValueAnimator.INFINITE); turn.start();
        ObjectAnimator grow = ObjectAnimator.ofPropertyValuesHolder(glow, PropertyValuesHolder.ofFloat(View.SCALE_X, 0.8f, 1.5f), PropertyValuesHolder.ofFloat(View.SCALE_Y, 0.8f, 1.5f), PropertyValuesHolder.ofFloat(View.ALPHA, 0.7f, 0f)); grow.setDuration(1800); grow.setRepeatCount(ValueAnimator.INFINITE); grow.start();
    }
    private void hold(boolean on) { busy = on; findViewById(R.id.accept).setEnabled(!on); findViewById(R.id.decline).setEnabled(!on); findViewById(R.id.buttons).setAlpha(on ? 0.5f : 1); }
    private void answer(boolean yes) {
        if (busy || job == null) return;
        hold(true);
        RingService.answer(job.id(), yes, (code, more) -> {
            if (isDestroyed()) return;
            hold(false);
            if (code == 200 && yes) { Toast.makeText(this, R.string.job_yours, Toast.LENGTH_LONG).show(); open(more); return; }
            if (code == 409 || code == 404) Toast.makeText(this, "too_far".equals(more) ? R.string.job_too_far : "no_time".equals(more) ? R.string.job_no_time : R.string.job_taken, Toast.LENGTH_LONG).show();
            else if (code != 200) { Toast.makeText(this, R.string.offline_body, Toast.LENGTH_LONG).show(); return; } // still ringing, so they can try again
            RingService.drop(job.id()); job = null;
            getWindow().getDecorView().post(redraw);
        });
    }
    private void open(String booking) {
        Intent page = Alerts.page(this, booking);
        KeyguardManager k = getSystemService(KeyguardManager.class);
        if (k.isKeyguardLocked()) k.requestDismissKeyguard(this, null); // the address is on the next page, so the phone must be unlocked first
        startActivity(page);
        if (RingService.waiting().isEmpty()) finish(); else { job = null; draw(); }
    }
    @Override protected void onDestroy() { if (RingService.screen == redraw) RingService.screen = null; super.onDestroy(); }
}

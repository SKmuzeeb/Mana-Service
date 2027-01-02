package com.manaservices.shell;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.location.Location;
import android.location.LocationManager;
import android.os.Build;
import android.os.CancellationSignal;
import android.os.Handler;
import android.os.Looper;
import androidx.core.content.ContextCompat;
import androidx.core.location.LocationManagerCompat;
import androidx.core.util.Consumer;

/** Where this phone is. Only while a page of ours is open, and only with permission. */
final class Here {
    private Here() {}
    private static final Handler main = new Handler(Looper.getMainLooper());
    /** Answers once, on the main thread, and with null when it is not found in time. `old` is how many milliseconds ago a position may have been taken if there is no new one. */
    static void find(Context c, long wait, long old, Consumer<Location> then) {
        LocationManager m = c.getSystemService(LocationManager.class);
        boolean fine = c.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
        if (m == null || !LocationManagerCompat.isLocationEnabled(m) || (!fine && c.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED)) { then.accept(null); return; }
        String by = Build.VERSION.SDK_INT >= 31 && m.isProviderEnabled(LocationManager.FUSED_PROVIDER) ? LocationManager.FUSED_PROVIDER : m.isProviderEnabled(LocationManager.NETWORK_PROVIDER) ? LocationManager.NETWORK_PROVIDER : LocationManager.GPS_PROVIDER;
        CancellationSignal stop = new CancellationSignal();
        boolean[] over = {false};
        Consumer<Location> once = found -> { if (over[0]) return; over[0] = true; then.accept(found != null ? found : last(m, old)); };
        Runnable late = () -> { stop.cancel(); once.accept(null); };
        main.postDelayed(late, wait);
        try { LocationManagerCompat.getCurrentLocation(m, by, stop, ContextCompat.getMainExecutor(c), found -> { main.removeCallbacks(late); once.accept(found); }); }
        catch (SecurityException | IllegalArgumentException e) { main.removeCallbacks(late); once.accept(null); }
    }
    @SuppressWarnings("MissingPermission")
    private static Location last(LocationManager m, long old) {
        Location best = null;
        for (String p : m.getProviders(true)) { try { Location l = m.getLastKnownLocation(p); if (l != null && System.currentTimeMillis() - l.getTime() < old && (best == null || l.getTime() > best.getTime())) best = l; } catch (SecurityException ignored) { } }
        return best;
    }
}

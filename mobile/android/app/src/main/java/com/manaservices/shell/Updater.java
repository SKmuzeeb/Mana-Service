package com.manaservices.shell;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.net.Uri;
import androidx.core.content.FileProvider;
import androidx.core.content.pm.PackageInfoCompat;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.function.IntConsumer;

/** Fetches the new version of this app from our own website. Android then asks the person, and refuses a file that is not signed with our key. */
final class Updater {
    private Updater() {}
    private static File file(Context c) { return new File(new File(c.getCacheDir(), "update"), "app.apk"); }

    /** A finished download is used again, so that nobody pays for it twice after saying no to Android once. */
    static void fetch(Context c, long wanted, int bytes, IntConsumer percent) throws IOException {
        File to = file(c), part = new File(to.getPath() + ".part");
        if (good(c, to, wanted)) { percent.accept(100); return; }
        File dir = to.getParentFile();
        if (dir == null || !dir.isDirectory() && !dir.mkdirs()) throw new IOException("No room");
        HttpURLConnection h = (HttpURLConnection) new URL(BuildConfig.START_URL.replaceAll("^(https?://[^/]+).*", "$1") + "/api/v1/public/apps/" + BuildConfig.FLAVOR + "/download").openConnection();
        try {
            h.setConnectTimeout(20_000); h.setReadTimeout(60_000);
            if (h.getResponseCode() != 200) throw new IOException("Answer " + h.getResponseCode());
            try (InputStream in = h.getInputStream(); FileOutputStream out = new FileOutputStream(part)) {
                byte[] b = new byte[64 * 1024]; long got = 0; int last = -1;
                for (int n; (n = in.read(b)) > 0; ) {
                    out.write(b, 0, n); got += n;
                    int p = (int) Math.min(99, got * 100 / Math.max(1, bytes));
                    if (p != last) percent.accept(last = p);
                }
            }
        } finally { h.disconnect(); }
        if (!good(c, part, wanted) || !part.renameTo(to)) { part.delete(); throw new IOException("Not the new app"); }
        percent.accept(100);
    }
    private static boolean good(Context c, File f, long wanted) {
        PackageInfo p = f.isFile() ? c.getPackageManager().getPackageArchiveInfo(f.getPath(), 0) : null;
        return p != null && BuildConfig.APPLICATION_ID.equals(p.packageName) && PackageInfoCompat.getLongVersionCode(p) >= wanted;
    }
    /** Android's own install screen. It stays open while this app is replaced, and ends with an Open button. */
    static Intent install(Context c) {
        Uri u = FileProvider.getUriForFile(c, BuildConfig.APPLICATION_ID + ".update", file(c));
        return new Intent(Intent.ACTION_VIEW).setDataAndType(u, "application/vnd.android.package-archive").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
    }
    /** The old download is of no use once the new version runs. */
    static void tidy(Context c) { File f = file(c); if (f.isFile() && !good(c, f, BuildConfig.VERSION_CODE + 1L)) f.delete(); }
}

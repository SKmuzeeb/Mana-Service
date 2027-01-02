package com.manaservices.shell;

import android.net.Uri;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.json.JSONException;
import org.json.JSONObject;

/** Small requests to our own server, for when no page is open. */
final class Server {
    /** `code` is 0 when the server could not be reached. */
    record Reply(int code, String body) {
        String field(String name) {
            try { JSONObject d = new JSONObject(body).getJSONObject("data"); return d.isNull(name) ? null : d.getString(name); } catch (JSONException e) { return null; }
        }
        /** Why it was refused, such as `too_far`. */
        String why() { try { return new JSONObject(body).getJSONObject("error").getString("code"); } catch (JSONException e) { return ""; } }
    }
    static volatile String home = BuildConfig.START_URL; // a test build can point somewhere else
    private Server() {}
    /** A photo of ours, made small enough to show. Null when there is none. */
    static android.graphics.Bitmap photo(String at) {
        HttpURLConnection c = null;
        try {
            Uri u = Uri.parse(home), p = Uri.parse(at);
            boolean ours = p.getAuthority() == null || p.getAuthority().equals(u.getAuthority());
            if (!ours && !"https".equals(p.getScheme())) return null;
            c = (HttpURLConnection) new URL(p.getAuthority() == null ? u.getScheme() + "://" + u.getAuthority() + at : at).openConnection();
            c.setConnectTimeout(8000); c.setReadTimeout(12_000);
            if (c.getResponseCode() != 200) return null;
            java.io.ByteArrayOutputStream all = new java.io.ByteArrayOutputStream(); byte[] b = new byte[16_384]; int n;
            try (InputStream in = c.getInputStream()) { while ((n = in.read(b)) > 0) { all.write(b, 0, n); if (all.size() > 6_000_000) return null; } }
            byte[] f = all.toByteArray(); android.graphics.BitmapFactory.Options o = new android.graphics.BitmapFactory.Options(); o.inJustDecodeBounds = true;
            android.graphics.BitmapFactory.decodeByteArray(f, 0, f.length, o); o.inJustDecodeBounds = false; o.inSampleSize = Math.max(1, Integer.highestOneBit(Math.max(1, Math.min(o.outWidth, o.outHeight) / 720)));
            return android.graphics.BitmapFactory.decodeByteArray(f, 0, f.length, o);
        } catch (IOException | RuntimeException e) { return null; } finally { if (c != null) c.disconnect(); }
    }
    /** Our host now and then passes on an empty "200" in place of the answer. Asked again under the same number, the server repeats its answer. */
    static Reply post(String path, String json) {
        String id = java.util.UUID.randomUUID().toString(); Reply r = once(id, path, json);
        for (int n = 0; n < 3 && r.code() == 200 && r.body().isEmpty(); n++) r = once(id, path, json);
        return r.code() == 200 && r.body().isEmpty() ? new Reply(0, "") : r;
    }
    private static Reply once(String id, String path, String json) {
        HttpURLConnection c = null;
        try {
            Uri u = Uri.parse(home);
            c = (HttpURLConnection) new URL(u.getScheme() + "://" + u.getAuthority() + "/api/v1" + path).openConnection();
            c.setConnectTimeout(8000); c.setReadTimeout(12_000); c.setRequestMethod("POST"); c.setDoOutput(true); c.setRequestProperty("Content-Type", "application/json"); c.setRequestProperty("X-Try", id);
            try (OutputStream o = c.getOutputStream()) { o.write(json.getBytes(StandardCharsets.UTF_8)); }
            int code = c.getResponseCode();
            try (InputStream in = code < 400 ? c.getInputStream() : c.getErrorStream()) {
                java.io.ByteArrayOutputStream all = new java.io.ByteArrayOutputStream(); byte[] b = new byte[4096]; int n;
                while (in != null && (n = in.read(b)) > 0 && all.size() < 65_536) all.write(b, 0, n);
                return new Reply(code, all.toString("UTF-8"));
            }
        } catch (IOException e) { return new Reply(0, ""); } finally { if (c != null) c.disconnect(); }
    }
}

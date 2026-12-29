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
    static Reply post(String path, String json) {
        HttpURLConnection c = null;
        try {
            Uri u = Uri.parse(home);
            c = (HttpURLConnection) new URL(u.getScheme() + "://" + u.getAuthority() + "/api/v1" + path).openConnection();
            c.setConnectTimeout(8000); c.setReadTimeout(12_000); c.setRequestMethod("POST"); c.setDoOutput(true); c.setRequestProperty("Content-Type", "application/json");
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

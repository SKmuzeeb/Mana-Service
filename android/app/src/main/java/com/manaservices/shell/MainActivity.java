package com.manaservices.shell;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.ProgressBar;
import android.widget.Toast;
import androidx.activity.ComponentActivity;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.SystemBarStyle;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.graphics.Insets;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import com.google.firebase.messaging.FirebaseMessaging;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Shows one Homiwell website as an app. The customer and provider apps differ only in address, name and icon. */
public class MainActivity extends ComponentActivity {
    private static final String ADDRESS = "address", ASKED = "asked";
    static final String OPEN = "com.manaservices.shell.OPEN";
    static boolean visible;
    private static MainActivity current;
    /** The way back to the page that said hello. */
    private JavaScriptReplyProxy pageLink;
    private String token;
    private GeolocationPermissions.Callback whereAsked;
    private String whereOrigin;
    private final ActivityResultLauncher<String> askNotifications = registerForActivityResult(new ActivityResultContracts.RequestPermission(), ok -> tellPage());
    private final ActivityResultLauncher<String[]> askPlace = registerForActivityResult(new ActivityResultContracts.RequestMultiplePermissions(), r -> { if (whereAsked != null) whereAsked.invoke(whereOrigin, r.containsValue(true), false); whereAsked = null; });
    private ViewGroup page;
    private ProgressBar progress;
    private View offline;
    private WebView web;
    private boolean failed, opened;
    private ValueCallback<Uri[]> chooser;
    private final ActivityResultLauncher<Intent> pickFile = registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), result -> {
        if (chooser == null) return;
        chooser.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result.getResultCode(), result.getData()));
        chooser = null;
    });
    /** Reconnects by itself when the internet comes back. */
    private final ConnectivityManager.NetworkCallback network = new ConnectivityManager.NetworkCallback() {
        @Override public void onAvailable(Network n) { runOnUiThread(() -> { if (failed && !isDestroyed()) reload(); }); }
    };
    private final OnBackPressedCallback back = new OnBackPressedCallback(false) {
        @Override public void handleOnBackPressed() { if (web != null) web.goBack(); }
    };

    @Override protected void onCreate(Bundle saved) {
        SplashScreen splash = SplashScreen.installSplashScreen(this);
        super.onCreate(saved);
        EdgeToEdge.enable(this, SystemBarStyle.light(0, 0), SystemBarStyle.light(0, 0));
        setContentView(R.layout.main);
        // Keep the logo up until the page has drawn something, but never longer than four seconds.
        splash.setKeepOnScreenCondition(() -> !opened);
        new Handler(Looper.getMainLooper()).postDelayed(() -> opened = true, 4000);
        page = findViewById(R.id.page);
        progress = findViewById(R.id.progress);
        offline = findViewById(R.id.offline);
        ViewCompat.setOnApplyWindowInsetsListener(findViewById(R.id.root), (v, insets) -> {
            Insets i = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime());
            v.setPadding(i.left, i.top, i.right, i.bottom);
            return WindowInsetsCompat.CONSUMED;
        });
        findViewById(R.id.test).setVisibility(BuildConfig.TEST_BUILD ? View.VISIBLE : View.GONE);
        findViewById(R.id.retry).setOnClickListener(v -> retry());
        getOnBackPressedDispatcher().addCallback(this, back);
        current = this;
        Server.home = start();
        createWebView();
        getSystemService(ConnectivityManager.class).registerDefaultNetworkCallback(network);
        if (openPass(getIntent()) || openPage(getIntent())) return;
        if (saved == null || web.restoreState(saved) == null) web.loadUrl(start());
    }

    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); if (!openPass(i)) openPage(i); }
    static boolean isId(String s) { return s != null && s.matches("[0-9a-fA-F-]{36}"); }
    /** A notification leads to the page of its booking or job. */
    private boolean openPage(Intent i) {
        String id = i == null || !OPEN.equals(i.getAction()) || (i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0 ? null : i.getStringExtra(OPEN);
        if (!isId(id)) return false;
        i.removeExtra(OPEN);
        web.loadUrl(Uri.parse(start()).buildUpon().appendPath(App.RINGS ? "jobs" : "bookings").appendPath(id).toString());
        return true;
    }
    /** The browser hands back a Google sign-in. Only the website can use it, together with a secret that never left this app. */
    private boolean openPass(Intent i) {
        Uri u = i == null || (i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0 ? null : i.getData();
        if (u == null || !BuildConfig.APPLICATION_ID.equals(u.getScheme()) || !"signin".equals(u.getHost())) return false;
        String pass = u.getQueryParameter("google");
        if (pass == null || !pass.matches("[A-Za-z0-9._-]{20,4096}")) return false;
        i.setData(null);
        web.loadUrl(Uri.parse(start()).buildUpon().appendPath("sign-in").appendQueryParameter("google", pass).toString());
        return true;
    }

    /** The fixed address of the website. Only a test build can be pointed somewhere else. */
    private String start() { return BuildConfig.TEST_BUILD ? settings().getString(ADDRESS, BuildConfig.START_URL) : BuildConfig.START_URL; }
    private SharedPreferences settings() { return getPreferences(MODE_PRIVATE); }

    private void retry() {
        String before = start();
        WindowCompat.getInsetsController(getWindow(), page).hide(WindowInsetsCompat.Type.ime());
        if (BuildConfig.TEST_BUILD) {
            String typed = ((EditText) findViewById(R.id.address)).getText().toString().trim();
            if (!typed.isEmpty() && !typed.contains("://")) typed = "http://" + typed;
            if (Uri.parse(typed).getHost() != null) settings().edit().putString(ADDRESS, typed).apply();
        }
        Server.home = start();
        if (!start().equals(before)) listen();
        if (start().equals(before)) reload(); else web.loadUrl(start());
    }
    /** Opens the page that failed again. */
    private void reload() {
        String at = web.getUrl();
        web.loadUrl(at != null && isOurs(Uri.parse(at)) ? at : start());
    }

    private boolean isOurs(Uri u) {
        Uri home = Uri.parse(start());
        return home.getScheme().equalsIgnoreCase(u.getScheme()) && home.getAuthority().equalsIgnoreCase(u.getAuthority());
    }

    @SuppressLint("SetJavaScriptEnabled") // The website needs it, and only the website is ever shown here.
    private void createWebView() {
        web = new WebView(this);
        page.addView(web, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setUserAgentString(s.getUserAgentString() + " ManaApp/" + BuildConfig.VERSION_CODE);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        listen();
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new Chrome());
        web.setDownloadListener((url, agent, disposition, type, length) -> openOutside(Uri.parse(url)));
    }

    /** Our own pages, and no others, can ask for alerts on this phone. */
    private void listen() {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return;
        Uri home = Uri.parse(start());
        try { WebViewCompat.removeWebMessageListener(web, "sevaApp"); } catch (RuntimeException ignored) { }
        WebViewCompat.addWebMessageListener(web, "sevaApp", Set.of(home.getScheme() + "://" + home.getAuthority()), (v, m, origin, mainFrame, reply) -> {
            if (!mainFrame || m.getData() == null) return;
            pageLink = reply;
            try { heard(new JSONObject(m.getData())); } catch (JSONException ignored) { }
        });
    }
    private void heard(JSONObject m) throws JSONException {
        switch (m.optString("type")) {
            case "hello": // someone is signed in
                if (App.PUSH) FirebaseMessaging.getInstance().getToken().addOnSuccessListener(this, t -> { token = t; tellPage(); });
                if (Build.VERSION.SDK_INT >= 33 && !Alerts.allowed(this) && !settings().getBoolean(ASKED, false)) { settings().edit().putBoolean(ASKED, true).apply(); askNotifications.launch(Manifest.permission.POST_NOTIFICATIONS); }
                tellPage(); break;
            case "keep": CookieManager.getInstance().flush(); break; // the sign-in was renewed
            case "bye": if (App.RINGS) RingService.dropAll(); break;
            case "allow": allow(m.optString("what")); break;
            case "ring":
                if (!App.RINGS) break;
                JSONArray a = m.getJSONArray("jobs");
                for (int i = 0; i < Math.min(a.length(), 20); i++) { JSONObject j = a.getJSONObject(i); RingService.ring(this, new Job(j.getString("id"), j.getString("key"), j.optString("service"), j.optString("when"), j.optString("place"), j.optString("price"), j.optString("distance"))); }
                break;
            case "stop": if (App.RINGS && isId(m.optString("id"))) RingService.drop(m.getString("id")); break;
            default: break;
        }
    }
    private void allow(String what) {
        Uri me = Uri.parse("package:" + getPackageName());
        boolean full = "fullScreen".equals(what) && Build.VERSION.SDK_INT >= 34;
        // After two refusals Android no longer asks, so the settings page is opened instead.
        if (!full && Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED && shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS)) { askNotifications.launch(Manifest.permission.POST_NOTIFICATIONS); return; }
        try { startActivity(full ? new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, me) : new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName())); }
        catch (ActivityNotFoundException e) { startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, me)); }
    }
    private void tellPage() {
        if (pageLink == null || isDestroyed()) return;
        try { pageLink.postMessage(new JSONObject().put("token", token == null ? JSONObject.NULL : token).put("notifications", Alerts.allowed(this)).put("fullScreen", Alerts.fullScreen(this)).toString()); }
        catch (JSONException | RuntimeException ignored) { } // that page is gone
    }
    static void tokenChanged() { new Handler(Looper.getMainLooper()).post(() -> { MainActivity a = current; if (a != null && a.pageLink != null) FirebaseMessaging.getInstance().getToken().addOnSuccessListener(a, t -> { a.token = t; a.tellPage(); }); }); }

    /** Phone numbers, maps, mail and other websites open in their own apps. */
    private void openOutside(Uri u) {
        String scheme = u.getScheme() == null ? "" : u.getScheme().toLowerCase(java.util.Locale.ROOT);
        String action;
        switch (scheme) {
            case "tel": action = Intent.ACTION_DIAL; break;
            case "mailto": action = Intent.ACTION_SENDTO; break;
            case "http": case "https": case "geo": action = Intent.ACTION_VIEW; break;
            default: return; // Never start arbitrary apps from a page.
        }
        try { startActivity(new Intent(action, u)); } catch (ActivityNotFoundException e) { Toast.makeText(this, R.string.no_app, Toast.LENGTH_LONG).show(); }
    }

    private void showOffline() {
        failed = true;
        opened = true;
        progress.setVisibility(View.GONE);
        ((EditText) findViewById(R.id.address)).setText(start());
        offline.setVisibility(View.VISIBLE);
    }

    private class Pages extends WebViewClient {
        @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            // Google does not allow signing in inside an app, so that one page opens in the browser.
            if (isOurs(r.getUrl()) && !"google".equals(r.getUrl().getLastPathSegment())) return false;
            openOutside(r.getUrl());
            return true;
        }
        @Override public void onPageStarted(WebView v, String url, Bitmap icon) { failed = false; }
        /** The page opens with its own logo and message, so the first drawing is enough to uncover it. */
        @Override public void onPageCommitVisible(WebView v, String url) {
            v.postVisualStateCallback(0, new WebView.VisualStateCallback() { @Override public void onComplete(long id) { opened = true; } });
        }
        @Override public void onPageFinished(WebView v, String url) {
            opened = true;
            if (!failed) offline.setVisibility(View.GONE);
            CookieManager.getInstance().flush();
        }
        @Override public void doUpdateVisitedHistory(WebView v, String url, boolean reload) { back.setEnabled(v.canGoBack()); }
        @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) { if (r.isForMainFrame()) showOffline(); }
        @Override public void onReceivedHttpError(WebView v, WebResourceRequest r, WebResourceResponse e) { if (r.isForMainFrame() && e.getStatusCode() >= 500) showOffline(); }
        /** Android may close the page's process to free memory. Start it again instead of crashing. */
        @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
            String at = v.getUrl();
            page.removeView(v);
            v.destroy();
            createWebView();
            web.loadUrl(at != null ? at : start());
            return true;
        }
    }

    private class Chrome extends WebChromeClient {
        @Override public void onProgressChanged(WebView v, int percent) {
            progress.setProgress(percent);
            progress.setVisibility(percent < 100 && !failed ? View.VISIBLE : View.GONE);
        }
        /** The page asks for the position only after a tap. Android then asks the person. */
        @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback done) {
            if (!isOurs(Uri.parse(origin))) { done.invoke(origin, false, false); return; }
            if (checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED) { done.invoke(origin, true, false); return; }
            whereAsked = done; whereOrigin = origin;
            askPlace.launch(new String[] { Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION });
        }
        @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> done, FileChooserParams params) {
            if (chooser != null) chooser.onReceiveValue(null);
            chooser = done;
            try { pickFile.launch(params.createIntent()); return true; } catch (ActivityNotFoundException e) { chooser = null; return false; }
        }
    }

    @Override protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }
    @Override protected void onPause() { super.onPause(); visible = false; CookieManager.getInstance().flush(); web.onPause(); }
    @Override protected void onResume() { super.onResume(); visible = true; web.onResume(); tellPage(); }
    @Override protected void onDestroy() { if (current == this) current = null; getSystemService(ConnectivityManager.class).unregisterNetworkCallback(network); page.removeView(web); web.destroy(); super.onDestroy(); }
}

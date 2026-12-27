package com.manaservices.shell;

import android.annotation.SuppressLint;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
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

/** Shows one Seva Connect website as an app. The customer and provider apps differ only in address, name and icon. */
public class MainActivity extends ComponentActivity {
    private static final String ADDRESS = "address";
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
        createWebView();
        getSystemService(ConnectivityManager.class).registerDefaultNetworkCallback(network);
        if (openPass(getIntent())) return;
        if (saved == null || web.restoreState(saved) == null) web.loadUrl(start());
    }

    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); openPass(i); }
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
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new Chrome());
        web.setDownloadListener((url, agent, disposition, type, length) -> openOutside(Uri.parse(url)));
    }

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
        @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> done, FileChooserParams params) {
            if (chooser != null) chooser.onReceiveValue(null);
            chooser = done;
            try { pickFile.launch(params.createIntent()); return true; } catch (ActivityNotFoundException e) { chooser = null; return false; }
        }
    }

    @Override protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }
    @Override protected void onPause() { super.onPause(); CookieManager.getInstance().flush(); web.onPause(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); }
    @Override protected void onDestroy() { getSystemService(ConnectivityManager.class).unregisterNetworkCallback(network); page.removeView(web); web.destroy(); super.onDestroy(); }
}

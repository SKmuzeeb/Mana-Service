package com.manaservices.shell;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import java.lang.ref.WeakReference;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * What Cashfree's payment page asks the phone, under the names that Cashfree chose: which UPI apps are here, and to open the one that was tapped.
 * Without it the page cannot see PhonePe, Google Pay or Paytm from inside an app and shows a QR code. Only payment links are answered.
 */
final class PayBridge {
    static final String SCHEMES = "(?i)upi|tez|gpay|phonepe|paytmmp|paytm|credpay|bhim|mobikwik|amazonpay|navipay|myairtel|super|kiwi|[a-z]*upi[a-z]*";
    private final WeakReference<Activity> screen;
    private PayBridge(Activity a) { screen = new WeakReference<>(a); }

    /** Gives the bridge to the payment page on the screen. It counts from the next page that is loaded there. */
    static boolean attach(Activity a) {
        WebView w = a == null ? null : find(a.getWindow().getDecorView());
        if (w == null) return false;
        w.addJavascriptInterface(new PayBridge(a), "Android");
        return true;
    }
    private static WebView find(View v) {
        if (v instanceof WebView) return (WebView) v;
        if (v instanceof ViewGroup) for (int n = ((ViewGroup) v).getChildCount() - 1; n >= 0; n--) { WebView w = find(((ViewGroup) v).getChildAt(n)); if (w != null) return w; }
        return null;
    }
    private static Intent view(String url) {
        Uri u = url == null ? null : Uri.parse(url);
        return u == null || u.getScheme() == null || !u.getScheme().matches(SCHEMES) ? null : new Intent(Intent.ACTION_VIEW, u);
    }
    @JavascriptInterface public String getAppList(String url) {
        JSONArray out = new JSONArray(); Activity a = screen.get(); Intent i = view(url);
        if (a == null || i == null) return out.toString();
        PackageManager pm = a.getPackageManager();
        for (ResolveInfo r : pm.queryIntentActivities(i, 0)) {
            try { out.put(new JSONObject().put("appName", String.valueOf(pm.getApplicationLabel(r.activityInfo.applicationInfo))).put("appPackage", r.activityInfo.packageName)); } catch (JSONException ignored) { }
        }
        return out.toString();
    }
    @JavascriptInterface public boolean openApp(String app, String url) {
        Activity a = screen.get(); Intent i = view(url);
        if (a == null || i == null || app == null) return false;
        List<ResolveInfo> can = a.getPackageManager().queryIntentActivities(i, 0);
        for (ResolveInfo r : can) if (app.equals(r.activityInfo.packageName)) {
            i.setClassName(r.activityInfo.packageName, r.activityInfo.name);
            a.runOnUiThread(() -> { try { a.startActivity(i); } catch (ActivityNotFoundException | SecurityException e) { android.util.Log.w("Homiwell", "UPI app: " + e); } });
            return true;
        }
        return false;
    }
}

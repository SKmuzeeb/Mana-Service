package com.manaservices.shell;

import android.app.Activity;
import android.content.ClipData;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.CancellationSignal;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.provider.Settings;
import android.view.HapticFeedbackConstants;
import androidx.browser.customtabs.CustomTabsIntent;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CredentialOption;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;
import com.facebook.react.bridge.Arguments;
import com.facebook.react.bridge.BaseActivityEventListener;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.bridge.ReadableArray;
import com.facebook.react.bridge.ReadableMap;
import com.facebook.react.bridge.WritableMap;
import com.facebook.react.modules.core.DeviceEventManagerModule;
import com.google.android.libraries.identity.googleid.GetGoogleIdOption;
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;
import com.google.android.play.core.appupdate.AppUpdateInfo;
import com.google.android.play.core.appupdate.AppUpdateManager;
import com.google.android.play.core.appupdate.AppUpdateManagerFactory;
import com.google.android.play.core.appupdate.AppUpdateOptions;
import com.google.android.play.core.install.model.AppUpdateType;
import com.google.android.play.core.install.model.UpdateAvailability;
import com.google.firebase.messaging.FirebaseMessaging;
import java.io.File;
import java.net.URISyntaxException;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.HashMap;
import java.util.Map;

/** What the screens may ask of the phone. */
public class PhoneModule extends ReactContextBaseJavaModule {
    private static final String SECRET = "google-secret";
    private static final int PICK = 4107, TAKE = 4108;
    private static volatile PhoneModule live;
    private final ReactApplicationContext c;
    private final Handler main = new Handler(Looper.getMainLooper());

    PhoneModule(ReactApplicationContext c) { super(c); this.c = c; live = this; }
    @Override public String getName() { return "Phone"; }
    @Override public void invalidate() { if (live == this) live = null; super.invalidate(); }
    static boolean isId(String s) { return s != null && s.matches("[0-9a-fA-F-]{36}"); }

    /** Tells the screens that something changed. Nothing happens while they are not running. */
    static void tell(String what, String id) {
        PhoneModule m = live;
        if (m == null || !m.c.hasActiveReactInstance()) return;
        try {
            WritableMap e = Arguments.createMap(); e.putString("what", what); e.putString("id", id);
            m.c.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter.class).emit("phone", e);
        } catch (RuntimeException ignored) { } // closing down
    }
    @ReactMethod public void addListener(String name) {}
    @ReactMethod public void removeListeners(double n) {}

    /* ---------- kept on this phone ---------- */
    private SharedPreferences kept() { return c.getSharedPreferences("app", Context.MODE_PRIVATE); }
    @Override public Map<String, Object> getConstants() {
        Map<String, Object> all = new HashMap<>(), first = new HashMap<>();
        for (Map.Entry<String, ?> e : kept().getAll().entrySet()) if (e.getValue() instanceof String && !e.getKey().equals(SECRET) && !e.getKey().startsWith(Vault.PREFIX)) first.put(e.getKey(), e.getValue());
        all.put("kept", first);
        all.put("app", BuildConfig.FLAVOR); all.put("applicationId", BuildConfig.APPLICATION_ID); all.put("version", BuildConfig.VERSION_NAME); all.put("site", BuildConfig.START_URL); all.put("test", BuildConfig.TEST_BUILD);
        all.put("build", BuildConfig.VERSION_CODE); all.put("store", BuildConfig.STORE); all.put("stage", BuildConfig.STAGE);
        return all;
    }
    @ReactMethod public void keep(String key, String value) {
        SharedPreferences.Editor e = kept().edit();
        if (value == null) e.remove(key); else e.putString(key, value);
        e.apply();
    }
    /** The sign-in, locked with a key that never leaves the phone's secure hardware. Written at once, so it survives a sudden power-off. */
    @ReactMethod public void keepSecret(String key, String value, Promise done) {
        try { kept().edit().putString(Vault.PREFIX + key, value == null ? null : Vault.lock(value)).commit(); done.resolve(true); }
        catch (GeneralSecurityException | java.io.IOException | RuntimeException e) { done.resolve(false); }
    }
    @ReactMethod public void readSecret(String key, Promise done) {
        String s = kept().getString(Vault.PREFIX + key, null);
        try { done.resolve(s == null ? null : Vault.open(s)); }
        catch (GeneralSecurityException | java.io.IOException | RuntimeException e) { done.resolve(null); } // the key is gone, so they sign in again
    }

    @ReactMethod public void drawn() { MainActivity.drawn = true; }

    /* ---------- alerts ---------- */
    @ReactMethod public void state(Promise done) {
        WritableMap s = Arguments.createMap();
        s.putBoolean("notifications", Alerts.allowed(c)); s.putBoolean("fullScreen", Alerts.fullScreen(c)); s.putString("token", null);
        if (!App.PUSH) { done.resolve(s); return; }
        FirebaseMessaging.getInstance().getToken().addOnCompleteListener(t -> { if (t.isSuccessful()) s.putString("token", t.getResult()); done.resolve(s); });
    }
    @ReactMethod public void allow(String what) {
        Uri me = Uri.parse("package:" + c.getPackageName());
        boolean full = "fullScreen".equals(what) && Build.VERSION.SDK_INT >= 34;
        if (!start(full ? new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, me) : "location".equals(what) ? new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, me) : "gps".equals(what) ? new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS)
            : new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, c.getPackageName()))) start(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, me));
    }
    @ReactMethod public void ring(ReadableArray jobs) {
        if (!App.RINGS) return;
        for (int i = 0; i < Math.min(jobs.size(), 20); i++) { ReadableMap j = jobs.getMap(i); if (j != null) RingService.ring(c, new Job(j.getString("id"), j.getString("key"), j.getString("service"), j.getString("when"), j.getString("place"), j.getString("price"), j.getString("distance"), j.hasKey("photo") ? j.getString("photo") : "")); }
    }
    @ReactMethod public void stopRinging(String id) { if (id == null) RingService.dropAll(); else RingService.drop(id); }

    /* ---------- where the phone is ---------- */
    /** Answers null when it cannot be found. The screens have asked for permission before this. */
    @ReactMethod public void locate(Promise done) { find(3_600_000, done); }
    /** For someone who is moving: only where they are at this moment. */
    @ReactMethod public void locateNow(Promise done) { find(8_000, done); }
    private void find(long oldest, Promise done) {
        main.post(() -> Here.find(c, 12_000, oldest, l -> {
            if (l == null) { done.resolve(null); return; }
            WritableMap p = Arguments.createMap(); p.putDouble("latitude", l.getLatitude()); p.putDouble("longitude", l.getLongitude());
            done.resolve(p);
        }));
    }

    /* ---------- other apps ---------- */
    private boolean start(Intent i) {
        Activity a = getReactApplicationContext().getCurrentActivity();
        try { if (a != null) a.startActivity(i); else c.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); return true; } catch (ActivityNotFoundException | SecurityException e) { return false; }
    }
    /** One photo from the phone, made small enough to send. Null when they closed the list, "bad" when it cannot be read. */
    @ReactMethod public void pickPhoto(Promise done) { pick(1280, 84, done); }
    /** Photos of the work are smaller, as there are many of them. */
    @ReactMethod public void pickSmall(Promise done) { pick(1080, 74, done); }
    private void pick(int most, int quality, Promise done) {
        Intent pick = Build.VERSION.SDK_INT >= 33 ? new Intent(MediaStore.ACTION_PICK_IMAGES) : new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE);
        photo(pick.setType("image/*"), PICK, null, most, quality, done);
    }
    /** The phone's own camera takes the photo, so this app needs no permission for the camera. */
    @ReactMethod public void takePhoto(Promise done) {
        File dir = new File(c.getCacheDir(), "shots"), shot = new File(dir, "shot.jpg");
        try {
            if (!dir.isDirectory() && !dir.mkdirs()) { done.resolve("bad"); return; }
            if (shot.exists() && !shot.delete()) { done.resolve("bad"); return; }
            Uri to = FileProvider.getUriForFile(c, BuildConfig.APPLICATION_ID + ".shots", shot);
            Intent take = new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, to).addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            take.setClipData(ClipData.newRawUri("", to));
            photo(take, TAKE, shot, 1080, 74, done);
        } catch (RuntimeException e) { done.resolve("bad"); }
    }
    private void photo(Intent ask, int code, File shot, int most, int quality, Promise done) {
        Activity a = getReactApplicationContext().getCurrentActivity();
        if (a == null) { done.resolve(null); return; }
        BaseActivityEventListener back = new BaseActivityEventListener() {
            @Override public void onActivityResult(Activity from, int asked, int result, Intent data) {
                if (asked != code) return;
                c.removeActivityEventListener(this);
                Uri u = result != Activity.RESULT_OK ? null : shot != null ? Uri.fromFile(shot) : data != null ? data.getData() : null;
                if (u == null) { done.resolve(null); return; }
                new Thread(() -> { String small = Photos.small(c, u, most, quality); if (shot != null && !shot.delete()) android.util.Log.w("Homiwell", "The full photo stayed"); done.resolve(small); }, "photo").start();
            }
        };
        c.addActivityEventListener(back);
        try { a.startActivityForResult(ask, code); } catch (ActivityNotFoundException | SecurityException e) { c.removeActivityEventListener(back); done.resolve("bad"); }
    }
    @ReactMethod public void tick() {
        main.post(() -> { Activity a = getReactApplicationContext().getCurrentActivity(); if (a != null) a.getWindow().getDecorView().performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP); });
    }
    /** Fetches the new version, telling how far it is, and opens Android's install screen. */
    @ReactMethod public void update(int build, int bytes, Promise done) {
        if (BuildConfig.STORE) { done.resolve(false); return; }
        new Thread(() -> {
            try {
                Updater.fetch(c, build, bytes, (p) -> { if (c.hasActiveReactInstance()) c.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter.class).emit("update", p); });
                main.post(() -> done.resolve(start(Updater.install(c))));
            } catch (java.io.IOException | RuntimeException e) { android.util.Log.w("Homiwell", "Update: " + e); done.resolve(false); }
        }, "update").start();
    }
    /** Asks Google Play whether it has a newer version. With `start`, Play's own update screen opens and restarts the app when it is done. */
    @ReactMethod public void playUpdate(boolean start, Promise done) {
        Activity a = getReactApplicationContext().getCurrentActivity();
        if (!BuildConfig.STORE || a == null) { done.resolve(false); return; }
        AppUpdateManager m = AppUpdateManagerFactory.create(a);
        m.getAppUpdateInfo().addOnCompleteListener(t -> {
            if (!t.isSuccessful()) { done.resolve(false); return; }
            AppUpdateInfo i = t.getResult(); int s = i.updateAvailability();
            boolean ready = s == UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS || (s == UpdateAvailability.UPDATE_AVAILABLE && i.isUpdateTypeAllowed(AppUpdateType.IMMEDIATE));
            if (ready && start) m.startUpdateFlow(i, a, AppUpdateOptions.newBuilder(AppUpdateType.IMMEDIATE).build());
            done.resolve(ready);
        });
    }
    /** Lets the payment page see and open the UPI apps on this phone. */
    /** Android's own window for printing. It can also save the page as a PDF. */
    @ReactMethod public void print(String name) {
        main.post(() -> {
            Activity a = getReactApplicationContext().getCurrentActivity();
            android.webkit.WebView w = a == null ? null : PayBridge.find(a.getWindow().getDecorView());
            if (w != null) ((android.print.PrintManager) a.getSystemService(android.content.Context.PRINT_SERVICE)).print("Shaan " + name, w.createPrintDocumentAdapter(name), new android.print.PrintAttributes.Builder().setMediaSize(android.print.PrintAttributes.MediaSize.ISO_A4).build());
        });
    }
    @ReactMethod public void payBridge(Promise done) { main.post(() -> done.resolve(PayBridge.attach(getReactApplicationContext().getCurrentActivity()))); }
    /** A UPI or bank app that the payment page asks for. Only pages to view, never a named part of another app. */
    @ReactMethod public void openPayApp(String url, Promise done) {
        try {
            Intent i = Intent.parseUri(url, Intent.URI_INTENT_SCHEME);
            if (!Intent.ACTION_VIEW.equals(i.getAction()) || i.getData() == null || !String.valueOf(i.getData().getScheme()).matches(PayBridge.SCHEMES + "|https")) { done.resolve(false); return; }
            i.addCategory(Intent.CATEGORY_BROWSABLE).setComponent(null); i.setSelector(null);
            i.setFlags(0);
            done.resolve(start(i));
        } catch (URISyntaxException e) { done.resolve(false); }
    }
    /**
     * Android's own "Choose an account" sheet, inside the app. Gives Google's token, "cancelled" when the person closed the sheet,
     * or nothing when this phone cannot show it (no Google Play, or the app is not registered with Google). The browser is used then.
     */
    @ReactMethod public void googleSheet(String clientId, Promise done) {
        Activity a = getReactApplicationContext().getCurrentActivity();
        if (a == null) { done.resolve(null); return; }
        sheet(a, clientId, false, done);
    }
    /** Some phones refuse the first kind of window but can show the second. An answer with `!` says why neither came. */
    private void sheet(Activity a, String clientId, boolean second, Promise done) {
        CredentialOption kind = second ? new GetGoogleIdOption.Builder().setServerClientId(clientId).setFilterByAuthorizedAccounts(false).build() : new GetSignInWithGoogleOption.Builder(clientId).build();
        GetCredentialRequest ask = new GetCredentialRequest.Builder().addCredentialOption(kind).build();
        CredentialManager.create(a).getCredentialAsync(a, ask, new CancellationSignal(), ContextCompat.getMainExecutor(a), new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
            @Override public void onResult(GetCredentialResponse r) {
                Credential x = r.getCredential();
                try { done.resolve(GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(x.getType()) ? GoogleIdTokenCredential.createFrom(x.getData()).getIdToken() : null); } catch (RuntimeException e) { done.resolve(null); }
            }
            @Override public void onError(GetCredentialException e) {
                android.util.Log.w("Homiwell", "Google sheet: " + e.getType() + " " + e.getMessage());
                // Google also says "cancelled" when it could not check the account, which is no choice of the person.
                if (e instanceof GetCredentialCancellationException && !String.valueOf(e.getMessage()).contains("reauth")) done.resolve("cancelled");
                else if (!second) sheet(a, clientId, true, done);
                else done.resolve("!" + e.getType() + " " + e.getMessage());
            }
        });
    }
    /**
     * The other way: Google's page in the phone's browser, which opens as a sheet over the app.
     * The browser gets the hash of a secret, and hands back a pass that works only together with that secret.
     */
    @ReactMethod public void googleSignIn(Promise done) {
        try {
            byte[] b = new byte[32]; new SecureRandom().nextBytes(b);
            String secret = hex(b), challenge = hex(MessageDigest.getInstance("SHA-256").digest(secret.getBytes(StandardCharsets.US_ASCII)));
            kept().edit().putString(SECRET, secret).commit();
            Uri page = Uri.parse(BuildConfig.START_URL).buildUpon().appendPath("google").appendQueryParameter("challenge", challenge).appendQueryParameter("app", BuildConfig.APPLICATION_ID).build();
            Activity a = getReactApplicationContext().getCurrentActivity();
            if (a == null) { done.resolve(false); return; }
            new CustomTabsIntent.Builder().setShowTitle(true).setShareState(CustomTabsIntent.SHARE_STATE_OFF).build().launchUrl(a, page);
            done.resolve(true);
        } catch (GeneralSecurityException | ActivityNotFoundException e) { done.resolve(false); }
    }
    /** The secret works once. */
    @ReactMethod public void googleSecret(Promise done) { String s = kept().getString(SECRET, null); kept().edit().remove(SECRET).apply(); done.resolve(s); }
    private static String hex(byte[] b) { StringBuilder s = new StringBuilder(); for (byte x : b) s.append(String.format("%02x", x)); return s.toString(); }
}

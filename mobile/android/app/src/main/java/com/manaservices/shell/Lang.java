package com.manaservices.shell;

import android.content.Context;
import android.content.res.Configuration;
import android.graphics.Typeface;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;
import android.widget.TextView;
import java.util.Locale;

/** The language and fonts chosen inside the app, for the few pages and messages that Android draws itself. */
final class Lang {
    private Lang() {}
    private static String chosen(Context c) { return c.getSharedPreferences("app", Context.MODE_PRIVATE).getString("lang", "en"); }
    /** The same context, with our texts in the language of the app and not of the phone. */
    static Context in(Context c) {
        Configuration f = new Configuration(c.getResources().getConfiguration());
        f.setLocale(new Locale(chosen(c), "IN"));
        return c.createConfigurationContext(f);
    }
    static void fonts(View v) {
        if (v instanceof ViewGroup g) { for (int i = 0; i < g.getChildCount(); i++) fonts(g.getChildAt(i)); return; }
        if (!(v instanceof TextView t)) return;
        String l = chosen(v.getContext()), family = "te".equals(l) ? "AnekTelugu" : "hi".equals(l) ? "AnekHindi" : "Jakarta";
        boolean bold = t.getTypeface() != null && t.getTypeface().isBold();
        try { t.setTypeface(Typeface.createFromAsset(v.getContext().getAssets(), "fonts/" + family + (bold ? "-Bold.ttf" : "-Medium.ttf"))); }
        catch (RuntimeException e) { Log.w("Lang", "A font is missing", e); }
    }
}

package com.manaservices.shell;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Matrix;
import android.media.ExifInterface;
import android.net.Uri;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

/** Makes a photo of the phone small enough to send: at most 1280 pixels, upright, and without where it was taken. */
final class Photos {
    private static final int MOST = 1280;
    private Photos() {}
    /** The address of the small copy, or "bad". */
    static String small(Context c, Uri u) {
        try {
            BitmapFactory.Options o = new BitmapFactory.Options(); o.inJustDecodeBounds = true;
            try (InputStream in = c.getContentResolver().openInputStream(u)) { BitmapFactory.decodeStream(in, null, o); }
            if (o.outWidth <= 0) return "bad";
            int big = Math.max(o.outWidth, o.outHeight), part = 1; while (big / (part * 2) >= MOST) part *= 2;
            o = new BitmapFactory.Options(); o.inSampleSize = part;
            Bitmap b; try (InputStream in = c.getContentResolver().openInputStream(u)) { b = BitmapFactory.decodeStream(in, null, o); }
            if (b == null) return "bad";
            int turn; try (InputStream in = c.getContentResolver().openInputStream(u)) { turn = new ExifInterface(in).getAttributeInt(ExifInterface.TAG_ORIENTATION, 1); } catch (IOException e) { turn = 1; }
            Matrix m = new Matrix(); float s = Math.min(1f, (float) MOST / Math.max(b.getWidth(), b.getHeight())); m.postScale(s, s);
            m.postRotate(turn == 6 ? 90 : turn == 3 ? 180 : turn == 8 ? 270 : 0);
            Bitmap done = Bitmap.createBitmap(b, 0, 0, b.getWidth(), b.getHeight(), m, true);
            if (done.hasAlpha()) { Bitmap flat = Bitmap.createBitmap(done.getWidth(), done.getHeight(), Bitmap.Config.ARGB_8888); flat.eraseColor(0xFFFFFFFF); new android.graphics.Canvas(flat).drawBitmap(done, 0, 0, null); done = flat; }
            File f = new File(c.getCacheDir(), "photo.jpg");
            try (OutputStream out = new FileOutputStream(f)) { done.compress(Bitmap.CompressFormat.JPEG, 84, out); }
            return Uri.fromFile(f).toString();
        } catch (IOException | RuntimeException | OutOfMemoryError e) { android.util.Log.w("Homiwell", "Photo: " + e); return "bad"; }
    }
}

package com.manaservices.shell;

import android.content.Context;
import android.content.Intent;
import android.media.AudioManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Locale;

/** Listens and speaks with what the phone already has, so it costs nothing. Use it on the main thread. */
final class Ears {
    /** `kind` is heard, final, level, error, spoken, or tongue (the language that was spoken, where the phone can tell). */
    interface Told { void tell(String kind, String text, double level); }
    private static SpeechRecognizer ear;
    private static TextToSpeech mouth;
    private static boolean ready, noInside;

    static boolean can(Context c) { return SpeechRecognizer.isRecognitionAvailable(c); }

    /** `waiting` only waits for "Hey Shaan": on the phone itself where it can, and without the start sound. */
    static void listen(Context c, String lang, boolean waiting, Told to) { listen(c, lang, waiting, false, to); }
    /** `over` listens while the phone is about to speak, so that people can interrupt it. */
    static void listen(Context c, String lang, boolean waiting, boolean over, Told to) {
        if (!waiting && !over) hush();
        quiet(c);
        stop();
        final boolean inside = waiting && !noInside && Build.VERSION.SDK_INT >= 31 && SpeechRecognizer.isOnDeviceRecognitionAvailable(c);
        final SpeechRecognizer mine = inside ? SpeechRecognizer.createOnDeviceSpeechRecognizer(c) : SpeechRecognizer.createSpeechRecognizer(c);
        ear = mine;
        mine.setRecognitionListener(new RecognitionListener() {
            private void say(String kind, Bundle b) {
                ArrayList<String> l = b == null ? null : b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                if (ear == mine && l != null && !l.isEmpty() && (kind.equals("final") || !l.get(0).isEmpty())) to.tell(kind, waiting ? String.join("\n", l) : l.get(0), 0); // every guess, because a name is easily heard as another word
            }
            @Override public void onReadyForSpeech(Bundle b) { }
            @Override public void onBeginningOfSpeech() { }
            @Override public void onRmsChanged(float db) { if (ear == mine && !waiting) to.tell("level", "", Math.max(0, Math.min(1, (db + 2) / 12))); }
            @Override public void onBufferReceived(byte[] b) { }
            @Override public void onEndOfSpeech() { if (ear == mine) quiet(c); }
            @Override public void onError(int e) {
                if (ear != mine) return;
                quiet(c);
                stop();
                if (inside && e != SpeechRecognizer.ERROR_NO_MATCH && e != SpeechRecognizer.ERROR_SPEECH_TIMEOUT) { noInside = true; to.tell("error", "again", e); return; } // it does not work on this phone, or not in this language: use the usual service
                to.tell("error", e == SpeechRecognizer.ERROR_NO_MATCH || e == SpeechRecognizer.ERROR_SPEECH_TIMEOUT ? "quiet" : e == SpeechRecognizer.ERROR_NETWORK || e == SpeechRecognizer.ERROR_NETWORK_TIMEOUT ? "net" : e == 12 || e == 13 ? "language" : "other", e);
            }
            @Override public void onResults(Bundle b) { if (ear == mine) quiet(c); say("final", b); if (ear == mine) stop(); }
            @Override public void onPartialResults(Bundle b) { say("heard", b); }
            @Override public void onEvent(int t, Bundle b) { }
            @Override public void onLanguageDetection(Bundle b) { String l = b.getString(SpeechRecognizer.DETECTED_LANGUAGE); if (ear == mine && l != null) to.tell("tongue", l, b.getInt(SpeechRecognizer.LANGUAGE_DETECTION_CONFIDENCE_LEVEL)); }
        });
        stayQuiet(c, mine);
        final Intent ask = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang).putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true).putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1).putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, c.getPackageName())
            .putExtra(RecognizerIntent.EXTRA_ENABLE_LANGUAGE_DETECTION, !waiting);
        if (waiting) { // fewer, longer tries, and it expects the name
            ask.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, 20000).putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 5);
            if (Build.VERSION.SDK_INT >= 33) ask.putStringArrayListExtra(RecognizerIntent.EXTRA_BIASING_STRINGS, new ArrayList<>(Arrays.asList("Hey Shaan", "Shaan", "Shaan are you there")));
        }
        mine.startListening(ask);
    }
    /** Turns the microphone off. */
    static void stop() { SpeechRecognizer e = ear; ear = null; if (e != null) { e.cancel(); e.destroy(); } }

    /** Says it, then tells `spoken`, also when this phone has no voice for the language. */
    static void say(Context c, String text, String lang, Told to) {
        talking = true; loud(c, 0);
        if (mouth == null) mouth = new TextToSpeech(c.getApplicationContext(), (s) -> { ready = s == TextToSpeech.SUCCESS; speak(text, lang, to); });
        else speak(text, lang, to);
    }
    private static void speak(String text, String lang, Told to) {
        if (!ready || mouth == null || mouth.setLanguage(Locale.forLanguageTag(lang)) < TextToSpeech.LANG_AVAILABLE) { talking = false; to.tell("spoken", text, 0); return; }
        // The most natural voice this phone has for the language.
        try {
            Voice best = mouth.getVoice();
            for (Voice v : mouth.getVoices()) if (v.getLocale().getLanguage().equals(Locale.forLanguageTag(lang).getLanguage()) && v.getLocale().getCountry().equals("IN") && !v.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED) && (best == null || v.getQuality() > best.getQuality())) best = v;
            if (best != null) mouth.setVoice(best);
        } catch (RuntimeException ignored) { } // some phones cannot list them
        mouth.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override public void onStart(String id) { }
            @Override public void onDone(String id) { talking = false; to.tell("spoken", text, 0); }
            @Override public void onError(String id) { talking = false; to.tell("spoken", text, 0); }
        });
        if (mouth.speak(text, TextToSpeech.QUEUE_FLUSH, null, "shaan") != TextToSpeech.SUCCESS) { talking = false; to.tell("spoken", text, 0); }
    }
    /* Google's speech service plays a sound whenever it starts or stops to listen. Here that is all the time, so those sounds are off while it listens, and on again for speaking. */
    private static final Handler later = new Handler(Looper.getMainLooper());
    private static final int[] SOUNDS = { AudioManager.STREAM_MUSIC, AudioManager.STREAM_SYSTEM, AudioManager.STREAM_NOTIFICATION };
    private static final long[] until = new long[SOUNDS.length];
    private static final boolean[] off = new boolean[SOUNDS.length];
    private static boolean talking;
    private static void quiet(AudioManager a, int n, int ms) {
        try { if (!off[n]) { if (a.isStreamMute(SOUNDS[n])) return; a.adjustStreamVolume(SOUNDS[n], AudioManager.ADJUST_MUTE, 0); off[n] = true; } } catch (RuntimeException e) { return; } // "do not disturb" forbids it
        until[n] = Math.max(until[n], SystemClock.uptimeMillis() + ms);
        later.postDelayed(() -> lift(a, n), ms + 20);
    }
    private static void lift(AudioManager a, int n) {
        if (!off[n] || SystemClock.uptimeMillis() < until[n]) return;
        off[n] = false;
        try { a.adjustStreamVolume(SOUNDS[n], AudioManager.ADJUST_UNMUTE, 0); } catch (RuntimeException ignored) { }
    }
    private static AudioManager audio(Context c) { return (AudioManager) c.getSystemService(Context.AUDIO_SERVICE); }
    private static void quiet(Context c) { AudioManager a = audio(c); if (!talking) quiet(a, 0, 3500); quiet(a, 1, 700); quiet(a, 2, 700); }
    /** For as long as this try listens. */
    private static void stayQuiet(Context c, SpeechRecognizer mine) { later.postDelayed(() -> { if (ear != mine) return; if (!talking) quiet(audio(c), 0, 3500); stayQuiet(c, mine); }, 2000); }
    /** All sounds are back, at once or after the last one of the speech service. */
    static void loud(Context c, int ms) { AudioManager a = audio(c); for (int n = 0; n < SOUNDS.length; n++) { final int m = n; until[n] = SystemClock.uptimeMillis() + ms; if (ms == 0) lift(a, n); else later.postDelayed(() -> lift(a, m), ms + 20); } }
    /** Music or a call: then it does not wait for "Hey Shaan". */
    static boolean busy(Context c) { AudioManager a = (AudioManager) c.getSystemService(Context.AUDIO_SERVICE); return a.isMusicActive() || a.getMode() != AudioManager.MODE_NORMAL; }
    static void hush() { talking = false; if (mouth != null) mouth.stop(); }
    private Ears() { }
}

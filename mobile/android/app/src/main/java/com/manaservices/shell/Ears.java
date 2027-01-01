package com.manaservices.shell;

import android.content.Context;
import android.content.Intent;
import android.media.AudioManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import java.util.ArrayList;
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
        stop();
        if (waiting) hush(c, 700); else if (over) { if (mouth == null || !mouth.isSpeaking()) hush(c, 450); } else if (mouth != null) mouth.stop();
        final boolean inside = waiting && !noInside && Build.VERSION.SDK_INT >= 31 && SpeechRecognizer.isOnDeviceRecognitionAvailable(c);
        final SpeechRecognizer mine = inside ? SpeechRecognizer.createOnDeviceSpeechRecognizer(c) : SpeechRecognizer.createSpeechRecognizer(c);
        ear = mine;
        mine.setRecognitionListener(new RecognitionListener() {
            private void say(String kind, Bundle b) {
                ArrayList<String> l = b == null ? null : b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                if (ear == mine && l != null && !l.isEmpty() && (kind.equals("final") || !l.get(0).isEmpty())) to.tell(kind, l.get(0), 0);
            }
            @Override public void onReadyForSpeech(Bundle b) { }
            @Override public void onBeginningOfSpeech() { }
            @Override public void onRmsChanged(float db) { if (ear == mine && !waiting) to.tell("level", "", Math.max(0, Math.min(1, (db + 2) / 12))); }
            @Override public void onBufferReceived(byte[] b) { }
            @Override public void onEndOfSpeech() { }
            @Override public void onError(int e) {
                if (ear != mine) return;
                stop();
                if (inside && (e == 12 || e == 13)) { noInside = true; to.tell("error", "quiet", 0); return; } // this language is not on the phone: use the usual service
                to.tell("error", e == SpeechRecognizer.ERROR_NO_MATCH || e == SpeechRecognizer.ERROR_SPEECH_TIMEOUT ? "quiet" : e == SpeechRecognizer.ERROR_NETWORK || e == SpeechRecognizer.ERROR_NETWORK_TIMEOUT ? "net" : e == 12 || e == 13 ? "language" : "other", 0);
            }
            @Override public void onResults(Bundle b) { say("final", b); if (ear == mine) stop(); }
            @Override public void onPartialResults(Bundle b) { say("heard", b); }
            @Override public void onEvent(int t, Bundle b) { }
            @Override public void onLanguageDetection(Bundle b) { String l = b.getString(SpeechRecognizer.DETECTED_LANGUAGE); if (ear == mine && l != null) to.tell("tongue", l, b.getInt(SpeechRecognizer.LANGUAGE_DETECTION_CONFIDENCE_LEVEL)); }
        });
        mine.startListening(new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang).putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true).putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1).putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, c.getPackageName())
            .putExtra(RecognizerIntent.EXTRA_ENABLE_LANGUAGE_DETECTION, !waiting));
    }
    /** Turns the microphone off. */
    static void stop() { SpeechRecognizer e = ear; ear = null; if (e != null) { e.cancel(); e.destroy(); } }

    /** Says it, then tells `spoken`, also when this phone has no voice for the language. */
    static void say(Context c, String text, String lang, Told to) {
        if (mouth == null) mouth = new TextToSpeech(c.getApplicationContext(), (s) -> { ready = s == TextToSpeech.SUCCESS; speak(text, lang, to); });
        else speak(text, lang, to);
    }
    private static void speak(String text, String lang, Told to) {
        if (!ready || mouth == null || mouth.setLanguage(Locale.forLanguageTag(lang)) < TextToSpeech.LANG_AVAILABLE) { to.tell("spoken", text, 0); return; }
        // The most natural voice this phone has for the language.
        try {
            Voice best = mouth.getVoice();
            for (Voice v : mouth.getVoices()) if (v.getLocale().getLanguage().equals(Locale.forLanguageTag(lang).getLanguage()) && v.getLocale().getCountry().equals("IN") && !v.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED) && (best == null || v.getQuality() > best.getQuality())) best = v;
            if (best != null) mouth.setVoice(best);
        } catch (RuntimeException ignored) { } // some phones cannot list them
        mouth.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override public void onStart(String id) { }
            @Override public void onDone(String id) { to.tell("spoken", text, 0); }
            @Override public void onError(String id) { to.tell("spoken", text, 0); }
        });
        if (mouth.speak(text, TextToSpeech.QUEUE_FLUSH, null, "shaan") != TextToSpeech.SUCCESS) to.tell("spoken", text, 0);
    }
    /** The phone plays a sound whenever it starts to listen. Nobody wants that every few seconds. */
    private static void hush(Context c, int ms) {
        AudioManager a = (AudioManager) c.getSystemService(Context.AUDIO_SERVICE);
        for (int s : new int[] { AudioManager.STREAM_MUSIC, AudioManager.STREAM_SYSTEM, AudioManager.STREAM_NOTIFICATION }) {
            try {
                if (a.isStreamMute(s)) continue;
                a.adjustStreamVolume(s, AudioManager.ADJUST_MUTE, 0);
                new Handler(Looper.getMainLooper()).postDelayed(() -> { try { a.adjustStreamVolume(s, AudioManager.ADJUST_UNMUTE, 0); } catch (RuntimeException ignored) { } }, ms);
            } catch (RuntimeException ignored) { } // "do not disturb" forbids it
        }
    }
    /** Music or a call: then it does not wait for "Hey Shaan". */
    static boolean busy(Context c) { AudioManager a = (AudioManager) c.getSystemService(Context.AUDIO_SERVICE); return a.isMusicActive() || a.getMode() != AudioManager.MODE_NORMAL; }
    static void hush() { if (mouth != null) mouth.stop(); }
    private Ears() { }
}

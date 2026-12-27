package com.manaservices.shell;

import android.content.Context;

/** Only the provider app rings. The shared code can call this in both. */
final class RingService {
    private RingService() {}
    static void ring(Context c, Job j) {}
    static void drop(String id) {}
    static void dropAll() {}
}

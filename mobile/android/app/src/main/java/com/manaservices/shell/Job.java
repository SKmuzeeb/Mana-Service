package com.manaservices.shell;

/** One ringing job. `key` lets this phone answer it without a signed-in page. */
record Job(String id, String key, String service, String when, String place, String price, String distance, String photo) {
    Job {
        key = clean(key); service = clean(service); when = clean(when); place = clean(place); price = clean(price); distance = clean(distance); photo = photo == null || photo.length() > 500 ? "" : photo;
    }
    private static String clean(String s) { return s == null ? "" : s.length() > 200 ? s.substring(0, 200) : s; }
}

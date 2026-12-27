package com.manaservices.shell;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.util.Map;

/** Messages from our server. Android wakes the app for them, also when it is closed. */
public class PushService extends FirebaseMessagingService {
    @Override public void onMessageReceived(RemoteMessage m) {
        Map<String, String> d = m.getData();
        String type = d.get("type"), id = d.get("id");
        if (type == null || id == null) return;
        switch (type) {
            case "ring": if (App.RINGS) RingService.ring(this, new Job(id, d.get("key"), d.get("service"), d.get("when"), d.get("place"), d.get("price"), d.get("distance"))); break;
            case "stop": if (App.RINGS) RingService.drop(id); break;
            case "news": Alerts.news(this, id, d.get("title"), d.get("body"), d.get("link")); break;
            default: break;
        }
    }
    @Override public void onNewToken(String token) { MainActivity.tokenChanged(); }
}

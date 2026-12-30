package com.manaservices.shell;

import android.net.Uri;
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
            case "ring":
                // A phone that was off gets its messages late. The job may be taken by then.
                if (Math.abs(System.currentTimeMillis() - m.getSentTime()) > 20_000) {
                    Server.Reply r = Server.post(App.RING_PATH + Uri.encode(id), "{\"key\":\"" + d.get("key") + "\"}");
                    if (r.code() == 404 || "false".equals(r.field("ringing"))) break;
                }
                PhoneModule.tell("ring", id); if (App.RINGS) RingService.ring(this, new Job(id, d.get("key"), d.get("service"), d.get("when"), d.get("place"), d.get("price"), d.get("distance"), d.get("photo"))); break;
            case "stop": if (App.RINGS) RingService.drop(id); break;
            case "news": PhoneModule.tell("news", id); Alerts.news(this, id, d.get("title"), d.get("body"), d.get("link")); break;
            default: break;
        }
    }
    @Override public void onNewToken(String token) { PhoneModule.tell("phone", null); }
}

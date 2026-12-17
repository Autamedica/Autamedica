package com.autamedica.companion;

import android.app.Notification;
import android.app.PendingIntent;
import android.app.RemoteInput;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

import org.json.JSONArray;
import org.json.JSONObject;

import org.json.JSONException;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

public final class CompanionNotificationListener extends NotificationListenerService {
    private static final int MAX_EVENTS = 80;
    private static final Deque<JSONObject> RECENT = new ArrayDeque<>();
    private static volatile CompanionNotificationListener instance;
    private static volatile boolean connected;

    public static boolean isConnected() {
        return connected && instance != null;
    }

    public static JSONArray getRecent(int limit) {
        JSONArray result = new JSONArray();
        int cap = Math.max(1, Math.min(MAX_EVENTS, limit));
        synchronized (RECENT) {
            int count = 0;
            for (JSONObject item : RECENT) {
                if (count++ >= cap) break;
                result.put(item);
            }
        }
        return result;
    }

    /**
     * Compact, deduplicated view of recent notifications (#1112): repeated posts with the same
     * package + title + text collapse into the most recent one with a {@code count}, and only the
     * fields needed to read and act on a notification are returned. {@code limit} counts unique items.
     */
    public static JSONArray getRecentCompact(int limit) throws JSONException {
        int cap = Math.max(1, Math.min(MAX_EVENTS, limit));
        List<JSONObject> snapshot;
        synchronized (RECENT) {
            snapshot = new ArrayList<>(RECENT);
        }
        List<String> keys = new ArrayList<>(snapshot.size());
        for (JSONObject item : snapshot) {
            keys.add(dedupKey(item.optString("package", ""), item.optString("title", ""), item.optString("text", "")));
        }
        int[] counts = collapseDuplicates(keys, cap);
        JSONArray result = new JSONArray();
        for (int i = 0; i < snapshot.size(); i++) {
            if (counts[i] > 0) result.put(compactItem(snapshot.get(i), counts[i]));
        }
        return result;
    }

    static String dedupKey(String pkg, String title, String text) {
        return normalizeForDedup(pkg) + '\u0001' + normalizeForDedup(title) + '\u0001' + normalizeForDedup(text);
    }

    private static String normalizeForDedup(String value) {
        return value == null ? "" : value.trim().replaceAll("\\s+", " ");
    }

    /**
     * For keys ordered newest-first, returns per-index counts: {@code counts[i] > 0} marks index i as
     * the representative (first occurrence) of its key among the first {@code cap} unique keys, with
     * the number of collapsed occurrences; every other index is 0.
     */
    static int[] collapseDuplicates(List<String> keys, int cap) {
        int[] counts = new int[keys.size()];
        Map<String, Integer> representative = new HashMap<>();
        int unique = 0;
        for (int i = 0; i < keys.size(); i++) {
            String key = keys.get(i);
            Integer rep = representative.get(key);
            if (rep != null) {
                if (rep >= 0) counts[rep]++;
                continue;
            }
            if (unique < cap) {
                representative.put(key, i);
                counts[i] = 1;
                unique++;
            } else {
                representative.put(key, -1);
            }
        }
        return counts;
    }

    private static JSONObject compactItem(JSONObject src, int count) throws JSONException {
        JSONObject out = new JSONObject();
        out.put("key", src.optString("key", ""));
        out.put("package", src.optString("package", ""));
        out.put("postTime", src.optLong("postTime", 0L));
        out.put("title", src.optString("title", ""));
        String bigText = src.optString("bigText", "");
        out.put("text", bigText.isEmpty() ? src.optString("text", "") : truncate(bigText, 500));
        out.put("count", count);
        JSONArray actions = src.optJSONArray("actions");
        if (actions != null && actions.length() > 0) {
            JSONArray compactActions = new JSONArray();
            for (int i = 0; i < actions.length(); i++) {
                JSONObject a = actions.optJSONObject(i);
                if (a == null) continue;
                JSONObject ca = new JSONObject();
                ca.put("index", a.optInt("index", i));
                ca.put("title", a.optString("title", ""));
                if (a.optBoolean("hasRemoteInput", false)) ca.put("hasRemoteInput", true);
                compactActions.put(ca);
            }
            if (compactActions.length() > 0) out.put("actions", compactActions);
        }
        return out;
    }

    public static JSONArray getActive(int limit) {
        JSONArray result = new JSONArray();
        CompanionNotificationListener svc = instance;
        if (svc == null || !connected) return result;
        int cap = Math.max(1, Math.min(MAX_EVENTS, limit));
        try {
            StatusBarNotification[] active = svc.getActiveNotifications();
            if (active == null) return result;
            for (StatusBarNotification sbn : active) {
                if (result.length() >= cap) break;
                if (sbn == null || sbn.getNotification() == null) continue;
                result.put(serializeNotification(sbn));
            }
        } catch (Exception ignored) {}
        return result;
    }

    public static boolean dismiss(String key) {
        CompanionNotificationListener svc = instance;
        if (svc == null || !connected || key == null || key.trim().isEmpty()) return false;
        try {
            svc.cancelNotification(key.trim());
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }

    public static JSONObject invokeAction(String key, int actionIndex, String replyText) throws Exception {
        JSONObject out = new JSONObject();
        CompanionNotificationListener svc = instance;
        if (svc == null || !connected) {
            return out.put("ok", false).put("reason", "notification_listener_disconnected");
        }
        if (key == null || key.trim().isEmpty()) {
            return out.put("ok", false).put("reason", "missing_key");
        }
        StatusBarNotification target = findActiveByKey(svc, key.trim());
        if (target == null || target.getNotification() == null) {
            return out.put("ok", false).put("reason", "notification_not_found");
        }
        Notification notif = target.getNotification();
        if (actionIndex < 0) {
            // Open main notification contentIntent
            PendingIntent pi = notif.contentIntent;
            if (pi == null) return out.put("ok", false).put("reason", "no_content_intent");
            pi.send();
            return out.put("ok", true).put("mode", "content_intent").put("key", target.getKey());
        }
        Notification.Action[] actions = notif.actions;
        if (actions == null || actionIndex >= actions.length || actions[actionIndex] == null) {
            return out.put("ok", false).put("reason", "action_not_found");
        }
        Notification.Action action = actions[actionIndex];
        PendingIntent pi = action.actionIntent;
        if (pi == null) return out.put("ok", false).put("reason", "missing_action_intent");

        RemoteInput[] remoteInputs = action.getRemoteInputs();
        if (remoteInputs != null && remoteInputs.length > 0 && replyText != null) {
            Intent fillIn = new Intent();
            Bundle results = new Bundle();
            results.putCharSequence(remoteInputs[0].getResultKey(), replyText);
            RemoteInput.addResultsToIntent(remoteInputs, fillIn, results);
            pi.send(svc, 0, fillIn);
            return out.put("ok", true).put("mode", "remote_input")
                .put("key", target.getKey())
                .put("actionTitle", safe(action.title));
        }
        pi.send();
        return out.put("ok", true).put("mode", "action_intent")
            .put("key", target.getKey())
            .put("actionTitle", safe(action.title));
    }

    private static StatusBarNotification findActiveByKey(CompanionNotificationListener svc, String key) {
        try {
            StatusBarNotification[] active = svc.getActiveNotifications();
            if (active == null) return null;
            for (StatusBarNotification sbn : active) {
                if (sbn != null && key.equals(sbn.getKey())) return sbn;
            }
        } catch (Exception ignored) {}
        return null;
    }

    public static void clearRecent() {
        synchronized (RECENT) {
            RECENT.clear();
        }
    }

    @Override public void onListenerConnected() {
        instance = this;
        connected = true;
        CompanionEventBus.shared().record("notification_listener_connected", getPackageName(), "", false);
    }

    @Override public void onListenerDisconnected() {
        connected = false;
        if (instance == this) instance = null;
        CompanionEventBus.shared().record("notification_listener_disconnected", getPackageName(), "", false);
    }

    @Override public void onDestroy() {
        connected = false;
        if (instance == this) instance = null;
        super.onDestroy();
    }

    @Override public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null || sbn.getNotification() == null) return;
        try {
            JSONObject item = serializeNotification(sbn);
            synchronized (RECENT) {
                RECENT.addFirst(item);
                while (RECENT.size() > MAX_EVENTS) RECENT.removeLast();
            }
            String title = item.optString("title", "");
            String text = item.optString("bigText", item.optString("text", ""));
            String summary = title + (text.isEmpty() ? "" : (title.isEmpty() ? text : ": " + text));
            CompanionEventBus.shared().record("notification_posted", sbn.getPackageName(), summary, false);
        } catch (Exception ignored) {}
    }

    private static JSONObject serializeNotification(StatusBarNotification sbn) throws Exception {
        Notification n = sbn.getNotification();
        Bundle extras = n.extras;
        String title = extras == null ? "" : safe(extras.getCharSequence(Notification.EXTRA_TITLE));
        String text = extras == null ? "" : safe(extras.getCharSequence(Notification.EXTRA_TEXT));
        String bigText = extras == null ? "" : safe(extras.getCharSequence(Notification.EXTRA_BIG_TEXT));
        String subText = extras == null ? "" : safe(extras.getCharSequence(Notification.EXTRA_SUB_TEXT));

        JSONObject item = new JSONObject();
        item.put("key", safe(sbn.getKey()));
        item.put("id", sbn.getId());
        item.put("package", safe(sbn.getPackageName()));
        item.put("postTime", sbn.getPostTime());
        item.put("ongoing", sbn.isOngoing());
        item.put("clearable", sbn.isClearable());
        if (Build.VERSION.SDK_INT >= 26 && n.getChannelId() != null) {
            item.put("channelId", n.getChannelId());
        }
        if (n.category != null) item.put("category", n.category);
        item.put("title", truncate(title, 200));
        item.put("text", truncate(text, 500));
        if (!bigText.isEmpty() && !bigText.equals(text)) {
            item.put("bigText", truncate(bigText, 1200));
        }
        if (!subText.isEmpty()) {
            item.put("subText", truncate(subText, 200));
        }

        if (extras != null) {
            CharSequence[] lines = extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES);
            if (lines != null && lines.length > 0) {
                JSONArray arr = new JSONArray();
                for (int i = 0; i < Math.min(lines.length, 10); i++) {
                    String line = safe(lines[i]).trim();
                    if (!line.isEmpty()) arr.put(truncate(line, 240));
                }
                if (arr.length() > 0) item.put("textLines", arr);
            }
        }

        if (n.actions != null && n.actions.length > 0) {
            JSONArray actionsJson = new JSONArray();
            for (int i = 0; i < n.actions.length; i++) {
                Notification.Action act = n.actions[i];
                if (act == null) continue;
                JSONObject aObj = new JSONObject();
                aObj.put("index", i);
                aObj.put("title", safe(act.title));
                RemoteInput[] inputs = act.getRemoteInputs();
                boolean hasRemote = inputs != null && inputs.length > 0;
                aObj.put("hasRemoteInput", hasRemote);
                if (hasRemote) {
                    aObj.put("remoteInputKey", safe(inputs[0].getResultKey()));
                    aObj.put("remoteInputLabel", safe(inputs[0].getLabel()));
                }
                actionsJson.put(aObj);
            }
            if (actionsJson.length() > 0) item.put("actions", actionsJson);
        }
        return item;
    }

    private static String safe(CharSequence value) {
        return value == null ? "" : value.toString();
    }

    private static String truncate(String value, int maxLen) {
        if (value == null) return "";
        return value.length() > maxLen ? value.substring(0, maxLen) : value;
    }
}

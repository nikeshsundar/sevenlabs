package com.calliope.phone;

import android.app.ActivityManager;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import android.util.Log;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.file.Files;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;
import org.json.JSONException;
import org.json.JSONObject;

/** What the pages can ask of the phone. The other end is src/renderer/src/phone.ts. */
public class Phone {
    private final MainActivity activity;
    private final WebView web;
    private final Engine engine;
    private final Models models;
    /** For what waits for the internet or the disk, so that a voice does not have to. */
    private final ExecutorService files = Executors.newSingleThreadExecutor();
    /** Finished sounds, until the page has fetched them. */
    private final Map<String, byte[]> sounds = new ConcurrentHashMap<>();
    private final AtomicInteger last = new AtomicInteger();
    private volatile boolean closed;
    /** The question that waits until the person has chosen a place for a file. */
    private int saving;

    Phone(MainActivity activity, WebView web) {
        this.activity = activity;
        this.web = web;
        engine = Engine.of(activity);
        models = new Models(activity);
        Reading.onHush = () -> run("fromPhone.hush()");
    }

    void close() {
        closed = true;
        Reading.onHush = null;
        files.shutdownNow();
    }

    private interface Work {
        /** Returns JSON. */
        String run() throws Exception;
    }

    private void run(String script) {
        activity.runOnUiThread(() -> {
            if (!closed) web.evaluateJavascript(script, null);
        });
    }

    private void answer(int call, String json) {
        run("fromPhone.answer(" + call + "," + json + ")");
    }

    private void refuse(int call, Throwable error) {
        Log.w("Calliope", error);
        String why = error.getMessage() != null ? error.getMessage() : error.toString();
        run("fromPhone.answer(" + call + ",null," + JSONObject.quote(why) + ")");
    }

    private void work(int call, ExecutorService on, Work work) {
        on.execute(() -> {
            try {
                answer(call, work.run());
            } catch (Exception | LinkageError | OutOfMemoryError error) {
                refuse(call, error);
            }
        });
    }

    private File collected(String purpose) {
        return new File(activity.getCacheDir(), purpose);
    }

    @JavascriptInterface
    public void ask(int call, String what, String json) {
        try {
            JSONObject about = new JSONObject(json);
            switch (what) {
                case "say":
                    work(call, engine.worker, () -> {
                        Engine.Sound sound = engine.say(about.getString("id"), about.getString("text"), about.getString("lang"),
                                about.getInt("sid"), (float) about.getDouble("speed"), about.getInt("seed"));
                        String path = "/sound/" + last.incrementAndGet();
                        ByteBuffer bytes = ByteBuffer.allocate(sound.samples.length * 4).order(ByteOrder.LITTLE_ENDIAN);
                        bytes.asFloatBuffer().put(sound.samples);
                        sounds.put(path, bytes.array());
                        return new JSONObject().put("sound", path).put("rate", sound.rate).toString();
                    });
                    break;
                case "warm":
                    work(call, engine.worker, () -> {
                        engine.warm();
                        return "null";
                    });
                    break;
                case "listen": {
                    byte[] pcm = Files.readAllBytes(collected("listen").toPath());
                    int rate = about.getInt("rate");
                    work(call, engine.worker, () -> engine.listen(pcm, rate).toString());
                    break;
                }
                case "fetch":
                    work(call, files, () -> {
                        activity.stayAwake(true);
                        try {
                            models.fetch(about.getString("models"), part -> run("fromPhone.step(" + part + ")"));
                        } finally {
                            activity.stayAwake(false);
                        }
                        return "null";
                    });
                    break;
                case "save":
                    activity.runOnUiThread(() -> askWhere(call, about.optString("name", "Calliope")));
                    break;
                default:
                    throw new JSONException("The phone cannot " + what);
            }
        } catch (JSONException | IOException error) {
            refuse(call, error);
        }
    }

    @JavascriptInterface
    public void stop(String id) {
        engine.stop(id);
    }

    @JavascriptInterface
    public void write(String purpose, String base64, boolean first) {
        // Never a path that a page made up.
        try (FileOutputStream out = new FileOutputStream(collected("save".equals(purpose) ? "save" : "listen"), !first)) {
            out.write(Base64.decode(base64, Base64.DEFAULT));
        } catch (IOException error) {
            // Thrown into the page, which tells the person.
            throw new IllegalStateException("The phone is full", error);
        }
    }

    @JavascriptInterface
    public void copy(String text) {
        activity.runOnUiThread(() -> ((ClipboardManager) activity.getSystemService(Context.CLIPBOARD_SERVICE)).setPrimaryClip(ClipData.newPlainText("Calliope", text)));
    }

    @JavascriptInterface
    public void playing(boolean on) {
        activity.runOnUiThread(() -> Reading.set(activity, on));
    }

    @JavascriptInterface
    public boolean has(String which) {
        return models.has(which);
    }

    @JavascriptInterface
    public double memory() {
        ActivityManager.MemoryInfo info = new ActivityManager.MemoryInfo();
        ((ActivityManager) activity.getSystemService(Context.ACTIVITY_SERVICE)).getMemoryInfo(info);
        return info.totalMem / 1e9;
    }

    byte[] sound(String path) {
        return sounds.remove(path);
    }

    // ---- Saving a file --------------------------------------------------------------

    private void askWhere(int call, String name) {
        if (saving != 0) answer(saving, "false");
        saving = call;
        String kind = name.endsWith(".wav") ? "audio/x-wav" : name.endsWith(".txt") ? "text/plain" : "application/octet-stream";
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(kind).putExtra(Intent.EXTRA_TITLE, name);
        try {
            activity.startActivityForResult(intent, MainActivity.SAVE);
        } catch (ActivityNotFoundException error) {
            saving = 0;
            refuse(call, error);
        }
    }

    /** Null when the person changed their mind. */
    void saveInto(Uri place) {
        int call = saving;
        saving = 0;
        if (call == 0) return;
        work(call, files, () -> {
            if (place == null) return "false";
            try (OutputStream out = activity.getContentResolver().openOutputStream(place, "wt")) {
                if (out == null) throw new IOException("Android does not let me write there.");
                Files.copy(collected("save").toPath(), out);
            }
            return "true";
        });
    }
}

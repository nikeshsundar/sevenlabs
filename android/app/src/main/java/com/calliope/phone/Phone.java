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
import android.widget.Toast;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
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
    private final Inbox inbox;
    private final Studio studio;
    private final ExecutorService recording = Executors.newSingleThreadExecutor();
    /** For what waits for the internet or the disk, so that a voice does not have to. */
    private final ExecutorService files = Executors.newSingleThreadExecutor();
    /** Finished sounds, until the page has fetched them. */
    private final Map<String, byte[]> sounds = new ConcurrentHashMap<>();
    private final AtomicInteger last = new AtomicInteger();
    private volatile boolean closed;
    /** The question that waits until the person has chosen a place for a file. */
    private int saving;
    private boolean savingSound;

    Phone(MainActivity activity, WebView web) {
        this.activity = activity;
        this.web = web;
        engine = Engine.of(activity);
        models = new Models(activity);
        inbox = new Inbox(activity);
        studio = new Studio(activity);
        Reading.page = new Reading.Page() {
            @Override
            public void hush() {
                run("fromPhone.hush()");
            }

            @Override
            public void press(String what) {
                run("fromPhone.press(" + JSONObject.quote(what) + ")");
            }
        };
    }

    void close() {
        closed = true;
        Reading.page = null;
        files.shutdownNow();
        recording.shutdownNow();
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

    /** The page fetches the answer like a sound: it is too long for a script. */
    private String offer(Studio.Answer answer) throws JSONException {
        String path = "/sound/" + last.incrementAndGet();
        sounds.put(path, answer.reply);
        return new JSONObject().put("status", answer.status).put("reply", path).toString();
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
                        Engine.Sound sound = engine.say(about.getString("id"), about.getString("text"), about.optJSONArray("sounds"), about.getString("lang"),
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
                        engine.warm(about.getString("models"));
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
                            String which = about.getString("models");
                            models.fetch(which, part -> run("fromPhone.step(" + JSONObject.quote(which) + "," + part + ")"));
                        } finally {
                            activity.stayAwake(false);
                        }
                        return "null";
                    });
                    break;
                case "drop":
                    work(call, engine.worker, () -> {
                        engine.drop(about.getString("models"));
                        return "null";
                    });
                    break;
                case "dictionary":
                    work(call, files, () -> {
                        String path = "/sound/" + last.incrementAndGet();
                        sounds.put(path, Files.readAllBytes(new File(models.folder(Models.NATURAL), "lexicon-us-en.txt").toPath()));
                        return new JSONObject().put("path", path).toString();
                    });
                    break;
                case "link":
                    work(call, files, () -> {
                        File into = inbox.fresh();
                        Web.Page page = Web.fetch(about.getString("url"), into);
                        return new JSONObject().put("path", inbox.offer(into)).put("url", page.url).put("type", page.type).toString();
                    });
                    break;
                case "studio":
                    work(call, recording, () -> offer(studio.ask(about.getString("id"), about.getString("model"), about.getString("question"))));
                    break;
                case "connect":
                    work(call, recording, () -> offer(studio.connect(about.getString("key"), about.getString("model"))));
                    break;
                case "forget":
                    studio.forget();
                    answer(call, "null");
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
        studio.stop(id);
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
    public void reading(String json) {
        try {
            JSONObject news = new JSONObject(json);
            boolean going = news.getBoolean("going");
            boolean open = news.getBoolean("open");
            String title = news.getString("title");
            String line = news.getString("line");
            activity.runOnUiThread(() -> {
                if (!closed) Reading.set(activity, going, open, title, line);
            });
        } catch (JSONException error) {
            Log.w("Calliope", error);
        }
    }

    @JavascriptInterface
    public void awake(boolean on) {
        activity.stayAwake(on);
    }

    @JavascriptInterface
    public void photo() {
        activity.runOnUiThread(activity::takePhoto);
    }

    @JavascriptInterface
    public void keys() {
        activity.runOnUiThread(() -> {
            try {
                activity.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://aistudio.google.com/apikey")));
            } catch (ActivityNotFoundException error) {
                Toast.makeText(activity, "Open aistudio.google.com/apikey in your browser.", Toast.LENGTH_LONG).show();
            }
        });
    }

    @JavascriptInterface
    public String sent() {
        return inbox.all();
    }

    @JavascriptInterface
    public boolean has(String which) {
        return "studio".equals(which) ? studio.ready() : models.has(which);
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

    InputStream file(String path) throws IOException {
        return inbox.open(path);
    }

    // ---- What other apps and the camera send ------------------------------------------

    private void arrived() {
        // Before the page has loaded, this does nothing, and the page asks by itself.
        run("window.fromPhone && fromPhone.sent()");
    }

    void take(Intent intent) {
        files.execute(() -> {
            try {
                inbox.take(intent);
                arrived();
            } catch (JSONException | IOException | RuntimeException error) {
                Log.w("Calliope", error);
                String why = error.getMessage() != null ? error.getMessage() : "I cannot open this.";
                activity.runOnUiThread(() -> Toast.makeText(activity, why, Toast.LENGTH_LONG).show());
            }
        });
    }

    void takeShot() {
        files.execute(() -> {
            File shot = Shot.file(activity);
            File into = inbox.fresh();
            if (shot.length() == 0 || !shot.renameTo(into)) return;
            try {
                inbox.add(into, "photo.jpg", "image/jpeg");
                arrived();
            } catch (JSONException error) {
                Log.w("Calliope", error);
            }
        });
    }

    // ---- Saving a file --------------------------------------------------------------

    private void askWhere(int call, String name) {
        if (saving != 0) answer(saving, "false");
        saving = call;
        savingSound = name.endsWith(".m4a");
        String kind = name.endsWith(".m4a") ? "audio/mp4" : name.endsWith(".txt") ? "text/plain" : "application/octet-stream";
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
            File ready = collected("save");
            if (savingSound) {
                ready = new File(activity.getCacheDir(), "save.m4a");
                Aac.encode(collected("save"), ready);
            }
            try (OutputStream out = activity.getContentResolver().openOutputStream(place, "wt")) {
                if (out == null) throw new IOException("Android does not let me write there.");
                Files.copy(ready.toPath(), out);
            } finally {
                collected("save").delete();
                if (savingSound) ready.delete();
            }
            return "true";
        });
    }
}

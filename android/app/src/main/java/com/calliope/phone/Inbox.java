package com.calliope.phone;

import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** What other apps and the camera hand over, until the page takes it. */
final class Inbox {
    private static final long MOST_BYTES = 500_000_000;

    private final Context context;
    private final File folder;
    private final List<JSONObject> waiting = new ArrayList<>();
    private final Map<String, File> files = new ConcurrentHashMap<>();
    private final AtomicInteger last = new AtomicInteger();

    Inbox(Context context) {
        this.context = context;
        folder = new File(context.getCacheDir(), "inbox");
        File[] old = folder.listFiles();
        if (old != null) for (File file : old) file.delete();
        folder.mkdirs();
    }

    static boolean isForUs(Intent intent) {
        String action = intent.getAction();
        return Intent.ACTION_SEND.equals(action) || Intent.ACTION_PROCESS_TEXT.equals(action) || Intent.ACTION_VIEW.equals(action);
    }

    /** Not on the main thread: a file may come from the internet. */
    void take(Intent intent) throws IOException, JSONException {
        String action = intent.getAction();
        Uri uri = Intent.ACTION_VIEW.equals(action) ? intent.getData() : null;
        if (Intent.ACTION_SEND.equals(action)) uri = stream(intent);
        if (uri != null) {
            takeFile(uri, intent.getType());
            return;
        }
        boolean selected = Intent.ACTION_PROCESS_TEXT.equals(action);
        CharSequence text = intent.getCharSequenceExtra(selected ? Intent.EXTRA_PROCESS_TEXT : Intent.EXTRA_TEXT);
        if (text == null || text.toString().trim().isEmpty()) return;
        String title = intent.getStringExtra(Intent.EXTRA_SUBJECT);
        add(new JSONObject().put("kind", "text").put("text", text.toString()).put("title", title != null ? title : "").put("selected", selected));
    }

    @SuppressWarnings("deprecation")
    private static Uri stream(Intent intent) {
        Object stream = intent.getParcelableExtra(Intent.EXTRA_STREAM);
        return stream instanceof Uri ? (Uri) stream : null;
    }

    private void takeFile(Uri uri, String type) throws IOException, JSONException {
        // Another app must not make this one open its own files.
        if (!ContentResolver.SCHEME_CONTENT.equals(uri.getScheme()) || Shot.AUTHORITY.equals(uri.getAuthority())) throw new IOException("I cannot open what this app sends.");
        ContentResolver from = context.getContentResolver();
        String name = null;
        try (Cursor cursor = from.query(uri, new String[] {OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) name = cursor.getString(0);
        } catch (RuntimeException error) {
            // It has no name. The file may still be fine.
        }
        String kind = from.getType(uri);
        File file = fresh();
        try (InputStream in = from.openInputStream(uri); OutputStream out = new FileOutputStream(file)) {
            if (in == null) throw new IOException("The other app does not give me the file.");
            byte[] buffer = new byte[1 << 16];
            long have = 0;
            for (int count; (count = in.read(buffer)) > 0; ) {
                if ((have += count) > MOST_BYTES) throw new IOException("This file is too big.");
                out.write(buffer, 0, count);
            }
        } catch (SecurityException error) {
            throw new IOException("The other app does not give me the file.", error);
        }
        add(file, name != null ? name : "Document", kind != null ? kind : type != null ? type : "");
    }

    File fresh() {
        return new File(folder, String.valueOf(last.incrementAndGet()));
    }

    void add(File file, String name, String type) throws JSONException {
        add(new JSONObject().put("kind", "file").put("path", offer(file)).put("name", name).put("type", type));
    }

    /** The address under which the page can fetch a file, once. */
    String offer(File file) {
        String path = "/inbox/" + file.getName();
        files.put(path, file);
        return path;
    }

    private synchronized void add(JSONObject one) {
        waiting.add(one);
    }

    synchronized String all() {
        String all = new JSONArray(waiting).toString();
        waiting.clear();
        return all;
    }

    InputStream open(String path) throws IOException {
        File file = files.remove(path);
        if (file == null) return null;
        InputStream in = new FileInputStream(file);
        // It stays readable until it is closed.
        file.delete();
        return in;
    }
}

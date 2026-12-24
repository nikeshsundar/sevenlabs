package com.calliope.phone;

import android.content.Context;
import android.content.SharedPreferences;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.SocketException;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.net.UnknownHostException;
import java.nio.charset.StandardCharsets;

/**
 * Carries questions to Google, and answers back. What they mean is known in src/shared/studio.ts.
 * The person's key is kept here, where no page can read it, and goes to this one address only.
 */
final class Studio {
    static final class Answer {
        final int status;
        final byte[] reply;

        Answer(int status, byte[] reply) {
            this.status = status;
            this.reply = reply;
        }
    }

    private static final String HOME = "https://generativelanguage.googleapis.com/v1beta/models/";
    private static final int MOST_BYTES = 40_000_000;

    private final SharedPreferences kept;
    private volatile String going = "";
    private volatile HttpURLConnection connection;

    Studio(Context context) {
        kept = context.getSharedPreferences("studio", Context.MODE_PRIVATE);
    }

    boolean ready() {
        return kept.contains("key");
    }

    void forget() {
        kept.edit().remove("key").commit();
    }

    /** Keeps the key when Google knows it. */
    Answer connect(String key, String model) throws IOException {
        if (!key.matches("[\\x21-\\x7e]{10,400}")) throw new IOException("This does not look like a key. Copy it once more.");
        Answer answer = send(key, model, null);
        if (answer.status == 200 || answer.status == 429) kept.edit().putString("key", key).commit();
        return answer;
    }

    Answer ask(String id, String model, String question) throws IOException {
        String key = kept.getString("key", null);
        if (key == null) throw new IOException("Go to Voices and connect the studio voices first.");
        going = id;
        try {
            return send(key, model, question);
        } finally {
            going = "";
        }
    }

    void stop(String id) {
        HttpURLConnection now = connection;
        // Closing it waits for the net, which the page must not.
        if (id.equals(going) && now != null) new Thread(now::disconnect).start();
    }

    private Answer send(String key, String model, String question) throws IOException {
        if (!model.matches("[a-z0-9.-]+")) throw new IOException("There is no such model.");
        HttpURLConnection to = (HttpURLConnection) new URL(HOME + model + (question != null ? ":generateContent" : "")).openConnection();
        connection = to;
        try {
            // The key must not follow to another address.
            to.setInstanceFollowRedirects(false);
            to.setConnectTimeout(20_000);
            to.setReadTimeout(180_000);
            to.setRequestProperty("x-goog-api-key", key);
            if (question != null) {
                byte[] body = question.getBytes(StandardCharsets.UTF_8);
                to.setDoOutput(true);
                to.setRequestProperty("Content-Type", "application/json");
                to.setFixedLengthStreamingMode(body.length);
                try (OutputStream out = to.getOutputStream()) {
                    out.write(body);
                }
            }
            int status = to.getResponseCode();
            try (InputStream in = status < 400 ? to.getInputStream() : to.getErrorStream()) {
                return new Answer(status, all(in));
            }
        } catch (UnknownHostException | SocketException | SocketTimeoutException error) {
            throw new IOException("I cannot reach Google. Is the internet on? The voices on the phone work without it.", error);
        } finally {
            connection = null;
            to.disconnect();
        }
    }

    private static byte[] all(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        if (in == null) return out.toByteArray();
        byte[] buffer = new byte[1 << 16];
        for (int count; (count = in.read(buffer)) > 0; ) {
            if (out.size() + count > MOST_BYTES) throw new IOException("Google's answer is too big.");
            out.write(buffer, 0, count);
        }
        return out.toByteArray();
    }
}

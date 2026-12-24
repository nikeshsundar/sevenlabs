package com.calliope.phone;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.SocketException;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.net.UnknownHostException;

/** Gets the web page that the person asked for. Nothing of it is ever run or shown, only its words are read. */
final class Web {
    static final class Page {
        final String url;
        final String type;

        Page(String url, String type) {
            this.url = url;
            this.type = type;
        }
    }

    private static final int MOST_BYTES = 60_000_000;

    private Web() {}

    static Page fetch(String address, File into) throws IOException {
        // Android allows no open connections, and nearly every site has the other kind.
        String url = address.replaceFirst("^(?i)http://", "https://");
        try {
            for (int hop = 0; hop < 8; hop++) {
                URL at = new URL(url);
                if (!"https".equalsIgnoreCase(at.getProtocol())) throw new IOException("This is not the address of a web page.");
                HttpURLConnection connection = (HttpURLConnection) at.openConnection();
                connection.setInstanceFollowRedirects(false);
                connection.setConnectTimeout(20_000);
                connection.setReadTimeout(30_000);
                connection.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android) Calliope");
                connection.setRequestProperty("Accept", "text/html,application/xhtml+xml,application/pdf,application/epub+zip,*/*;q=0.5");
                try {
                    int status = connection.getResponseCode();
                    String next = connection.getHeaderField("Location");
                    if (status >= 300 && status < 400 && next != null) {
                        url = new URL(at, next).toString().replaceFirst("^(?i)http://", "https://");
                        continue;
                    }
                    if (status != 200) throw new IOException("The page does not open (" + status + ").");
                    try (InputStream in = connection.getInputStream(); OutputStream out = new FileOutputStream(into)) {
                        byte[] buffer = new byte[1 << 16];
                        long have = 0;
                        for (int count; (count = in.read(buffer)) > 0; ) {
                            if ((have += count) > MOST_BYTES) throw new IOException("This page is too big.");
                            out.write(buffer, 0, count);
                        }
                    }
                    String type = connection.getContentType();
                    return new Page(url, type != null ? type : "");
                } finally {
                    connection.disconnect();
                }
            }
            throw new IOException("This address only leads to others.");
        } catch (UnknownHostException | SocketException | SocketTimeoutException error) {
            throw new IOException("I cannot reach this page. Is the internet on, and the address right?", error);
        }
    }
}

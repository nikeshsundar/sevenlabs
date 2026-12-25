package com.calliope.phone;

import android.content.Context;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.SocketException;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.net.UnknownHostException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import org.apache.commons.compress.archivers.tar.TarArchiveEntry;
import org.apache.commons.compress.archivers.tar.TarArchiveInputStream;
import org.apache.commons.compress.compressors.bzip2.BZip2CompressorInputStream;

/** The models, which are fetched once. The only thing in this app that uses the internet. */
final class Models {
    static final String VOICES = "voices";
    static final String EARS = "ears";
    static final String NATURAL = "natural";

    interface Step {
        /** From 0 to 1, and 1 as long as it is unpacked. */
        void done(double part);
    }

    private static final class Pack {
        final String url;
        final String sha;
        final long size;
        final Set<String> files;

        Pack(String name, String sha, long size, String... files) {
            url = "https://github.com/k2-fsa/sherpa-onnx/releases/download/" + name;
            this.sha = sha;
            this.size = size;
            this.files = Set.of(files);
        }
    }

    /** The same as in scripts/get-models.mjs. */
    private static final Map<String, Pack> PACKS = Map.of(
            VOICES, new Pack("tts-models/sherpa-onnx-supertonic-3-tts-int8-2026-05-11.tar.bz2",
                    "82fa96f91c4ef8abaae3a14a3f4153facf88bed821d1f7331cec2700f432c427", 128774318L,
                    "duration_predictor.int8.onnx", "text_encoder.int8.onnx", "vector_estimator.int8.onnx", "vocoder.int8.onnx",
                    "tts.json", "unicode_indexer.bin", "voice.bin", "LICENSE"),
            NATURAL, new Pack("tts-models/kokoro-multi-lang-v1_0.tar.bz2",
                    "60703707bc05ccd48d60e1eb723f38b07d6e474795a0b6a588d7220400e0f7a4", 349886476L,
                    "model.onnx", "voices.bin", "tokens.txt", "lexicon-us-en.txt", "LICENSE"),
            EARS, new Pack("asr-models/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8.tar.bz2",
                    "daf34ca320386195087cf4a8fe1080b50cc3da2a5648a6a06291f69be5ca18e8", 488343609L,
                    "encoder.int8.onnx", "decoder.int8.onnx", "joiner.int8.onnx", "tokens.txt"));

    private final File root;

    Models(Context context) {
        // Not in the backup of the phone, which would be full at once.
        root = new File(context.getNoBackupFilesDir(), "models");
    }

    File folder(String which) {
        return new File(root, which);
    }

    /** The folder gets its name only when it is complete. */
    boolean has(String which) {
        return PACKS.containsKey(which) && folder(which).isDirectory();
    }

    void fetch(String which, Step step) throws IOException {
        Pack pack = PACKS.get(which);
        if (pack == null) throw new IOException("There is no such model");
        if (has(which)) return;
        if (!root.isDirectory() && !root.mkdirs()) throw new IOException("I cannot write to the memory of the phone.");
        File archive = new File(root, which + ".part");
        // The archive and what comes out of it are there together for a moment.
        long needed = pack.size * 5 / 2 - archive.length();
        if (root.getUsableSpace() < needed) throw new IOException("There is not enough room on the phone. " + needed / 1_000_000 + " MB have to be free.");
        try {
            download(pack, archive, step);
        } catch (UnknownHostException | SocketException | SocketTimeoutException error) {
            throw new IOException("The internet went away. What is already here is kept.", error);
        }
        step.done(1);
        if (!pack.sha.equals(shaOf(archive))) {
            archive.delete();
            throw new IOException("The file arrived damaged. Please try again.");
        }
        File fresh = new File(root, which + ".new");
        clear(fresh);
        if (!fresh.mkdirs()) throw new IOException("I cannot write to the memory of the phone.");
        unpack(pack, archive, fresh);
        if (!fresh.renameTo(folder(which))) throw new IOException("I cannot write to the memory of the phone.");
        archive.delete();
    }

    private static void download(Pack pack, File archive, Step step) throws IOException {
        long have = archive.length();
        if (have > pack.size) {
            archive.delete();
            have = 0;
        }
        if (have == pack.size) return;
        HttpURLConnection connection = (HttpURLConnection) new URL(pack.url).openConnection();
        connection.setConnectTimeout(20_000);
        connection.setReadTimeout(30_000);
        if (have > 0) connection.setRequestProperty("Range", "bytes=" + have + "-");
        try {
            int status = connection.getResponseCode();
            if (status != 200 && status != 206) throw new IOException("The server does not give me the file (" + status + "). Please try again later.");
            // It does not know how to go on in the middle, and starts again.
            if (status == 200) have = 0;
            try (InputStream in = connection.getInputStream(); OutputStream out = new FileOutputStream(archive, status == 206)) {
                byte[] buffer = new byte[1 << 16];
                int told = -1;
                for (int count; (count = in.read(buffer)) > 0; ) {
                    out.write(buffer, 0, count);
                    have += count;
                    int part = (int) (1000 * have / pack.size);
                    if (part > told) step.done(Math.min(0.999, (told = part) / 1000.0));
                }
            }
            if (have < pack.size) throw new SocketException("It ended too early");
        } finally {
            connection.disconnect();
        }
    }

    private static String shaOf(File file) throws IOException {
        try (InputStream in = new FileInputStream(file)) {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] buffer = new byte[1 << 16];
            for (int count; (count = in.read(buffer)) > 0; ) digest.update(buffer, 0, count);
            StringBuilder text = new StringBuilder();
            for (byte one : digest.digest()) text.append(String.format("%02x", one));
            return text.toString();
        } catch (NoSuchAlgorithmException error) {
            throw new IOException(error);
        }
    }

    private static void unpack(Pack pack, File archive, File into) throws IOException {
        Set<String> missing = new HashSet<>(pack.files);
        try (TarArchiveInputStream tar = new TarArchiveInputStream(new BZip2CompressorInputStream(new BufferedInputStream(new FileInputStream(archive), 1 << 16)))) {
            byte[] buffer = new byte[1 << 16];
            for (TarArchiveEntry entry; (entry = tar.getNextEntry()) != null && !missing.isEmpty(); ) {
                String name = entry.getName().substring(entry.getName().lastIndexOf('/') + 1);
                // Only names from the list above ever become part of a path.
                if (!entry.isFile() || !missing.remove(name)) continue;
                try (OutputStream out = new FileOutputStream(new File(into, name))) {
                    for (int count; (count = tar.read(buffer)) > 0; ) out.write(buffer, 0, count);
                }
            }
        }
        if (!missing.isEmpty()) throw new IOException("The file arrived without " + missing);
    }

    /** Gives the room back. It loses its name first, so that half of it never counts as complete. */
    void drop(String which) throws IOException {
        if (!has(which)) return;
        File old = new File(root, which + ".old");
        clear(old);
        if (!folder(which).renameTo(old)) throw new IOException("I cannot delete this.");
        clear(old);
    }

    private static void clear(File folder) {
        File[] files = folder.listFiles();
        if (files != null) for (File file : files) file.delete();
        folder.delete();
    }
}

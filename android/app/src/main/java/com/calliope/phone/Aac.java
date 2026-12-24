package com.calliope.phone;

import android.media.MediaCodec;
import android.media.MediaCodecInfo;
import android.media.MediaFormat;
import android.media.MediaMuxer;
import java.io.BufferedInputStream;
import java.io.DataInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;

/** Turns the WAV files of src/shared/wav.ts into M4A, a tenth of the size. */
final class Aac {
    private static final int HEADER = 44;

    private Aac() {}

    static void encode(File wav, File m4a) throws IOException {
        try (DataInputStream in = new DataInputStream(new BufferedInputStream(new FileInputStream(wav), 1 << 16))) {
            byte[] header = new byte[HEADER];
            in.readFully(header);
            int rate = ByteBuffer.wrap(header).order(ByteOrder.LITTLE_ENDIAN).getInt(24);
            MediaFormat format = MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_AAC, rate, 1);
            format.setInteger(MediaFormat.KEY_AAC_PROFILE, MediaCodecInfo.CodecProfileLevel.AACObjectLC);
            format.setInteger(MediaFormat.KEY_BIT_RATE, rate > 32000 ? 96_000 : 64_000);
            format.setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, 1 << 15);
            MediaCodec codec = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_AAC);
            MediaMuxer muxer = null;
            boolean started = false;
            try {
                codec.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE);
                codec.start();
                muxer = new MediaMuxer(m4a.getPath(), MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
                MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
                byte[] piece = new byte[1 << 13];
                long samples = 0;
                int track = -1;
                boolean allIn = false;
                while (true) {
                    int free = allIn ? -1 : codec.dequeueInputBuffer(10_000);
                    if (free >= 0) {
                        ByteBuffer buffer = codec.getInputBuffer(free);
                        int count = fill(in, piece, Math.min(piece.length, buffer.capacity()) & ~1);
                        long time = samples * 1_000_000 / rate;
                        buffer.clear();
                        buffer.put(piece, 0, count);
                        samples += count / 2;
                        allIn = count == 0;
                        codec.queueInputBuffer(free, 0, count, time, allIn ? MediaCodec.BUFFER_FLAG_END_OF_STREAM : 0);
                    }
                    int ready = codec.dequeueOutputBuffer(info, 10_000);
                    if (ready == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                        track = muxer.addTrack(codec.getOutputFormat());
                        muxer.start();
                        started = true;
                    } else if (ready >= 0) {
                        // The settings of the decoder are in the format already.
                        boolean settings = (info.flags & MediaCodec.BUFFER_FLAG_CODEC_CONFIG) != 0;
                        if (info.size > 0 && !settings) muxer.writeSampleData(track, codec.getOutputBuffer(ready), info);
                        codec.releaseOutputBuffer(ready, false);
                        if ((info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) break;
                    }
                }
            } finally {
                codec.release();
                if (muxer != null) {
                    if (started) muxer.stop();
                    muxer.release();
                }
            }
        }
    }

    /** As much as fits, always whole samples. Zero at the end. */
    private static int fill(DataInputStream in, byte[] piece, int most) throws IOException {
        int have = 0;
        for (int count; have < most && (count = in.read(piece, have, most - have)) > 0; ) have += count;
        return have & ~1;
    }
}

package com.calliope.phone;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.os.IBinder;
import android.os.PowerManager;
import android.util.Log;

/**
 * Tells Android that somebody is being read to. Without it, the app would be
 * frozen some seconds after the screen goes off.
 */
public class Reading extends Service {
    private static final String CHANNEL = "reading";
    /** Longer than any line takes. Asked for again with every line. */
    private static final long AWAKE_MS = 10 * 60_000;

    /** The page has to be quiet now. */
    static Runnable onHush;
    private static Reading now;
    private static boolean on;

    private AudioManager audio;
    private AudioFocusRequest focus;
    private PowerManager.WakeLock awake;
    private final BroadcastReceiver unplugged = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            hush();
        }
    };

    static boolean isOn() {
        return on;
    }

    /** On the main thread, like everything here. */
    static void set(Context context, boolean wanted) {
        if (wanted && now != null) now.stay();
        if (wanted == on) return;
        Intent service = new Intent(context, Reading.class);
        if (!wanted) {
            on = false;
            context.stopService(service);
            return;
        }
        try {
            context.startForegroundService(service);
            on = true;
        } catch (IllegalStateException error) {
            // Started from the background, which Android does not like. It reads on as long as it may.
            Log.w("Calliope", error);
        }
    }

    private static void hush() {
        if (onHush != null) onHush.run();
    }

    @Override
    public void onCreate() {
        now = this;
        NotificationManager notes = getSystemService(NotificationManager.class);
        notes.createNotificationChannel(new NotificationChannel(CHANNEL, "Reading aloud", NotificationManager.IMPORTANCE_LOW));
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        startForeground(1, new Notification.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.bars)
                .setColor(getColor(R.color.tint))
                .setContentTitle("Calliope is reading")
                .setContentIntent(open)
                .setOngoing(true)
                .build());

        audio = getSystemService(AudioManager.class);
        AudioAttributes speech = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build();
        focus = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                .setAudioAttributes(speech)
                // Quieter is no help with speech. It pauses for that too.
                .setWillPauseWhenDucked(true)
                .setOnAudioFocusChangeListener(change -> {
                    if (change < 0) hush();
                })
                .build();
        registerReceiver(unplugged, new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY));
        awake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "calliope:reading");
        awake.setReferenceCounted(false);
        stay();
    }

    private void stay() {
        awake.acquire(AWAKE_MS);
        audio.requestAudioFocus(focus);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int id) {
        return START_NOT_STICKY;
    }

    @Override
    public void onDestroy() {
        now = null;
        on = false;
        unregisterReceiver(unplugged);
        audio.abandonAudioFocusRequest(focus);
        if (awake.isHeld()) awake.release();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}

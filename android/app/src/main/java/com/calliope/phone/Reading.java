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
import android.graphics.drawable.Icon;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.util.Log;

/**
 * Tells Android that somebody is being read to. Without it, the app would be
 * frozen some seconds after the screen goes off. It also puts the reading on the
 * lock screen, and hears the buttons there and on earphones.
 */
public class Reading extends Service {
    interface Page {
        /** Somebody calls, another app plays, or the headphones were pulled out. */
        void hush();

        void press(String what);
    }

    private static final String CHANNEL = "reading";
    /** Longer than any line takes. Asked for again with every line. */
    private static final long AWAKE_MS = 10 * 60_000;
    /** How long a paused reading can be continued from the lock screen. */
    private static final long PAUSED_MS = 15 * 60_000;

    private static final long OURSELVES_MS = 1500;

    static Page page;
    private static Reading now;
    private static boolean starting;
    /** What the page said last. */
    private static boolean going;
    private static boolean open;
    private static String title = "Calliope";
    private static String line = "";

    private final Handler later = new Handler(Looper.getMainLooper());
    private final Runnable end = this::finish;
    private AudioManager audio;
    private AudioFocusRequest focus;
    private PowerManager.WakeLock awake;
    private MediaSession session;
    private long asked;
    private boolean shownGoing;
    private String shownTitle;
    private final BroadcastReceiver unplugged = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            hush();
        }
    };

    static boolean isOn() {
        return going || now != null;
    }

    /** On the main thread, like everything here. */
    static void set(Context context, boolean isGoing, boolean isOpen, String newTitle, String newLine) {
        going = isGoing;
        open = isOpen;
        title = newTitle;
        line = newLine;
        if (now != null) {
            now.show();
        } else if (going && !starting) {
            try {
                context.startForegroundService(new Intent(context, Reading.class));
                starting = true;
            } catch (IllegalStateException error) {
                // Started from the background, which Android does not like. It reads on as long as it may.
                Log.w("Calliope", error);
            }
        }
    }

    private static void hush() {
        if (page != null) page.hush();
    }

    private static void press(String what) {
        if (page != null) page.press(what);
    }

    @Override
    public void onCreate() {
        now = this;
        starting = false;
        NotificationManager notes = getSystemService(NotificationManager.class);
        notes.createNotificationChannel(new NotificationChannel(CHANNEL, "Reading aloud", NotificationManager.IMPORTANCE_LOW));

        session = new MediaSession(this, "Calliope");
        session.setSessionActivity(openApp());
        session.setCallback(new MediaSession.Callback() {
            @Override
            public void onPlay() {
                press("play");
            }

            @Override
            public void onPause() {
                press("pause");
            }

            @Override
            public void onStop() {
                press("pause");
            }

            @Override
            public void onSkipToNext() {
                press("next");
            }

            @Override
            public void onSkipToPrevious() {
                press("previous");
            }
        });
        session.setActive(true);

        audio = getSystemService(AudioManager.class);
        AudioAttributes speech = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build();
        focus = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                .setAudioAttributes(speech)
                // Quieter is no help with speech. It pauses for that too.
                .setWillPauseWhenDucked(true)
                .setOnAudioFocusChangeListener(change -> {
                    // The web view may ask for the sound as well, right after, and that is no reason to stop.
                    if (change < 0 && SystemClock.elapsedRealtime() - asked > OURSELVES_MS) hush();
                })
                .build();
        registerReceiver(unplugged, new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY));
        awake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "calliope:reading");
        awake.setReferenceCounted(false);
        // Android insists on this, even if the reading is over by now.
        startForeground(1, note());
        show();
    }

    private PendingIntent openApp() {
        return PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
    }

    private Notification.Action button(int icon, String name, String what) {
        Intent intent = new Intent(this, Reading.class).setAction(what);
        PendingIntent press = PendingIntent.getService(this, 0, intent, PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Action.Builder(Icon.createWithResource(this, icon), name, press).build();
    }

    private Notification note() {
        return new Notification.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.bars)
                .setColor(getColor(R.color.tint))
                .setContentTitle(title)
                .setContentText(line)
                .setContentIntent(openApp())
                .setOngoing(going)
                .setShowWhen(false)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .addAction(button(android.R.drawable.ic_media_previous, "Back one line", "previous"))
                .addAction(going ? button(android.R.drawable.ic_media_pause, "Pause", "pause") : button(android.R.drawable.ic_media_play, "Play", "play"))
                .addAction(button(android.R.drawable.ic_media_next, "Next line", "next"))
                .setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken()).setShowActionsInCompactView(0, 1, 2))
                .build();
    }

    private void show() {
        // A voice that only said hello leaves nothing to go on with.
        if (!going && !open) {
            finish();
            return;
        }
        later.removeCallbacks(end);
        if (going) {
            awake.acquire(AWAKE_MS);
            if (!shownGoing) {
                asked = SystemClock.elapsedRealtime();
                audio.requestAudioFocus(focus);
            }
        } else {
            if (awake.isHeld()) awake.release();
            later.postDelayed(end, PAUSED_MS);
        }
        shownGoing = going;
        session.setPlaybackState(new PlaybackState.Builder()
                .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_STOP
                        | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS)
                .setState(going ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED, PlaybackState.PLAYBACK_POSITION_UNKNOWN, 1)
                .build());
        String shown = title + "\n" + line;
        if (!shown.equals(shownTitle)) {
            session.setMetadata(new MediaMetadata.Builder().putString(MediaMetadata.METADATA_KEY_TITLE, line).putString(MediaMetadata.METADATA_KEY_ARTIST, title).build());
            shownTitle = shown;
        }
        getSystemService(NotificationManager.class).notify(1, note());
    }

    private void finish() {
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int id) {
        String what = intent != null ? intent.getAction() : null;
        if (what != null) press(what);
        return START_NOT_STICKY;
    }

    @Override
    public void onDestroy() {
        now = null;
        later.removeCallbacks(end);
        unregisterReceiver(unplugged);
        audio.abandonAudioFocusRequest(focus);
        session.release();
        if (awake.isHeld()) awake.release();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}

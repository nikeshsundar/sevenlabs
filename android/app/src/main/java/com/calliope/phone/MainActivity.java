package com.calliope.phone;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.MimeTypeMap;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ServiceWorkerClient;
import android.webkit.ServiceWorkerController;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;

/** The window: the pages of Calliope in a web view that cannot reach the internet. */
public class MainActivity extends Activity {
    /** Set aside by Google for pages that come with an app. Nobody can own it. */
    private static final String HOME = "appassets.androidplatform.net";
    /** The first one that knows light-dark(), which the style sheet is built on. */
    private static final int OLDEST_WEB_VIEW = 123;
    private static final int CHOOSE = 1;
    private static final String[] MICROPHONE_ONLY = {PermissionRequest.RESOURCE_AUDIO_CAPTURE};
    static final int SAVE = 2;
    private static final int SHOT = 3;
    private static final int MICROPHONE = 4;
    private static final Map<String, String> KINDS =
            Map.of("html", "text/html", "js", "text/javascript", "mjs", "text/javascript", "css", "text/css", "webp", "image/webp", "woff2", "font/woff2");

    private WebView web;
    private Phone phone;
    private ValueCallback<Uri[]> choosing;
    private PermissionRequest asking;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.ground));
        phone = new Phone(this, web);
        FrameLayout frame = new FrameLayout(this);
        frame.setBackgroundColor(getColor(R.color.ground));
        frame.addView(web);
        // The app is drawn behind the bars of Android and the keyboard. Nothing may hide there.
        frame.setOnApplyWindowInsetsListener((view, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                Insets taken = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(taken.left, taken.top, taken.right, taken.bottom);
                return WindowInsets.CONSUMED;
            }
            view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(), insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets.consumeSystemWindowInsets();
        });
        setContentView(frame);

        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setMediaPlaybackRequiresUserGesture(false);
        // The size of letters that the person chose for all apps.
        settings.setTextZoom(Math.min(130, Math.round(100 * getResources().getConfiguration().fontScale)));
        web.addJavascriptInterface(phone, "phone");
        web.setWebViewClient(new Pages());
        // The readers of PDFs and photos run beside the page, and some versions ask here for their files.
        ServiceWorkerController.getInstance().setServiceWorkerClient(new ServiceWorkerClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebResourceRequest request) {
                return answer(request);
            }
        });
        web.setWebChromeClient(new Files());
        if (tooOld()) {
            new AlertDialog.Builder(this)
                    .setMessage("Calliope needs a newer “Android System WebView”. Please update it in the Play Store, then open Calliope again.")
                    .setPositiveButton("OK", (dialog, which) -> finish())
                    .setCancelable(false)
                    .show();
            return;
        }
        web.loadUrl("https://" + HOME + "/index.html");
        // Not again when the window is made anew, or is opened from the list of recent apps.
        if (state == null) take(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        take(intent);
    }

    private void take(Intent intent) {
        if (intent == null || (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        if (Inbox.isForUs(intent)) phone.take(intent);
    }

    /** The camera app takes it, so this app needs no permission for the camera. */
    void takePhoto() {
        Shot.file(this).delete();
        try {
            if (!Shot.file(this).createNewFile()) throw new IOException();
            Intent intent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE)
                    .putExtra(MediaStore.EXTRA_OUTPUT, Shot.PLACE)
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            intent.setClipData(ClipData.newRawUri("", Shot.PLACE));
            startActivityForResult(intent, SHOT);
        } catch (ActivityNotFoundException | IOException | SecurityException error) {
            Toast.makeText(this, "I cannot open the camera. Take the photo with the camera app, then open it here.", Toast.LENGTH_LONG).show();
        }
    }

    private static boolean tooOld() {
        PackageInfo info = WebView.getCurrentWebViewPackage();
        if (info == null || info.versionName == null) return false;
        try {
            return Integer.parseInt(info.versionName.split("\\.")[0]) < OLDEST_WEB_VIEW;
        } catch (NumberFormatException error) {
            return false;
        }
    }

    /** A big download is on its way. */
    void stayAwake(boolean on) {
        runOnUiThread(() -> {
            if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        });
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        web.evaluateJavascript("window.fromPhone ? fromPhone.back() : false", done -> {
            // Not closed: a reading goes on.
            if (!"true".equals(done)) moveTaskToBack(true);
        });
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        if (request == CHOOSE && choosing != null) {
            choosing.onReceiveValue(chosen(result, data));
            choosing = null;
        } else if (request == SAVE) {
            phone.saveInto(result == RESULT_OK && data != null ? data.getData() : null);
        } else if (request == SHOT && result == RESULT_OK) {
            // Also when Android closed this window while the camera was open.
            phone.takeShot();
        }
    }

    @Override
    public void onRequestPermissionsResult(int request, String[] names, int[] answers) {
        if (request != MICROPHONE || asking == null) return;
        if (answers.length > 0 && answers[0] == PackageManager.PERMISSION_GRANTED) asking.grant(MICROPHONE_ONLY);
        else asking.deny();
        asking = null;
    }

    @Override
    public void onTrimMemory(int level) {
        super.onTrimMemory(level);
        if (level >= TRIM_MEMORY_BACKGROUND && !Reading.isOn()) Engine.of(this).rest();
    }

    @Override
    protected void onDestroy() {
        phone.close();
        web.destroy();
        super.onDestroy();
    }

    /** Android wants kinds of files, and the page also names endings. */
    private static String[] kinds(String[] wanted) {
        Set<String> kinds = new LinkedHashSet<>();
        for (String list : wanted) {
            for (String one : list.split(",")) {
                String kind = one.trim();
                if (kind.startsWith(".")) kind = MimeTypeMap.getSingleton().getMimeTypeFromExtension(kind.substring(1));
                if (kind != null && kind.contains("/")) kinds.add(kind);
            }
        }
        return kinds.isEmpty() ? new String[] {"*/*"} : kinds.toArray(new String[0]);
    }

    /** One file, or several, which come in another way. */
    private static Uri[] chosen(int result, Intent data) {
        if (result != RESULT_OK || data == null) return null;
        ClipData several = data.getClipData();
        if (several == null) return data.getData() != null ? new Uri[] {data.getData()} : null;
        Uri[] all = new Uri[several.getItemCount()];
        for (int i = 0; i < all.length; i++) all[i] = several.getItemAt(i).getUri();
        return all;
    }

    /** Everything that the pages ask for comes from here, and nothing from anywhere else. */
    private WebResourceResponse answer(WebResourceRequest request) {
        Uri url = request.getUrl();
        String path = url.getPath();
        if (HOME.equals(url.getHost()) && path != null) {
            byte[] sound = phone.sound(path);
            if (sound != null) return new WebResourceResponse("application/octet-stream", null, new ByteArrayInputStream(sound));
            try {
                InputStream given = phone.file(path);
                if (given != null) return new WebResourceResponse("application/octet-stream", null, given);
                InputStream file = getAssets().open("pages" + path);
                String kind = KINDS.get(path.substring(path.lastIndexOf('.') + 1));
                return new WebResourceResponse(kind != null ? kind : "application/octet-stream", "utf-8", file);
            } catch (IOException error) {
                // Falls through: there is no such page.
            }
        }
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not here", null, new ByteArrayInputStream(new byte[0]));
    }

    private class Pages extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            return answer(request);
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return true;
        }

        /** Android took the memory of the page away. */
        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            recreate();
            return true;
        }
    }

    private class Files extends WebChromeClient {
        /** The page wants to record. Only our own page is ever loaded, but it is checked all the same. */
        @Override
        public void onPermissionRequest(PermissionRequest request) {
            boolean microphone = Arrays.asList(request.getResources()).contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE);
            if (!microphone || !HOME.equals(request.getOrigin().getHost())) {
                request.deny();
            } else if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                request.grant(MICROPHONE_ONLY);
            } else {
                if (asking != null) asking.deny();
                asking = request;
                requestPermissions(new String[] {Manifest.permission.RECORD_AUDIO}, MICROPHONE);
            }
        }

        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams wanted) {
            if (choosing != null) choosing.onReceiveValue(null);
            choosing = callback;
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("*/*")
                    .putExtra(Intent.EXTRA_MIME_TYPES, kinds(wanted.getAcceptTypes()))
                    .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, wanted.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
            try {
                startActivityForResult(intent, CHOOSE);
            } catch (android.content.ActivityNotFoundException error) {
                choosing = null;
                return false;
            }
            return true;
        }

        @Override
        public boolean onConsoleMessage(ConsoleMessage message) {
            android.util.Log.println(message.messageLevel() == ConsoleMessage.MessageLevel.ERROR ? android.util.Log.ERROR : android.util.Log.INFO,
                    "Calliope", message.message() + " (" + message.sourceId() + ":" + message.lineNumber() + ")");
            return true;
        }
    }
}

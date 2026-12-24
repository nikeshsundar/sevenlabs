package com.calliope.phone;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Map;

/** The window: the pages of Calliope in a web view that cannot reach the internet. */
public class MainActivity extends Activity {
    /** Set aside by Google for pages that come with an app. Nobody can own it. */
    private static final String HOME = "appassets.androidplatform.net";
    /** The first one that knows light-dark(), which the style sheet is built on. */
    private static final int OLDEST_WEB_VIEW = 123;
    private static final int CHOOSE = 1;
    static final int SAVE = 2;
    private static final Map<String, String> KINDS =
            Map.of("html", "text/html", "js", "text/javascript", "css", "text/css", "webp", "image/webp", "woff2", "font/woff2");

    private WebView web;
    private Phone phone;
    private ValueCallback<Uri[]> choosing;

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
            choosing.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
            choosing = null;
        } else if (request == SAVE) {
            phone.saveInto(result == RESULT_OK && data != null ? data.getData() : null);
        }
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

    private class Pages extends WebViewClient {
        /** Everything that the pages ask for comes from here, and nothing from anywhere else. */
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            String path = url.getPath();
            if (HOME.equals(url.getHost()) && path != null) {
                byte[] sound = phone.sound(path);
                if (sound != null) return new WebResourceResponse("application/octet-stream", null, new ByteArrayInputStream(sound));
                try {
                    InputStream file = getAssets().open("pages" + path);
                    String kind = KINDS.get(path.substring(path.lastIndexOf('.') + 1));
                    return new WebResourceResponse(kind != null ? kind : "application/octet-stream", "utf-8", file);
                } catch (IOException error) {
                    // Falls through: there is no such page.
                }
            }
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not here", null, new ByteArrayInputStream(new byte[0]));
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
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams wanted) {
            if (choosing != null) choosing.onReceiveValue(null);
            choosing = callback;
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("*/*")
                    .putExtra(Intent.EXTRA_MIME_TYPES, new String[] {"audio/*", "video/*"});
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

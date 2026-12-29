package veyra.player;

import android.app.Activity;
import android.content.pm.ApplicationInfo;
import android.content.res.Configuration;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import java.io.ByteArrayOutputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

// The only document is packaged in the APK. No network permission, remote
// content, JavaScript bridge or general access to file:// and content://.
public final class GameActivity extends Activity {
    private static final String ENTRY = "https://appassets.androidplatform.net/assets/game.html";
    private WebView game;
    private FrameLayout safeFrame;

    @SuppressWarnings("deprecation")
    private static WindowInsets placeContent(View parent, WindowInsets insets) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            int types = WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout()
                      | WindowInsets.Type.systemGestures();
            android.graphics.Insets edges = insets.getInsets(types);
            parent.setPadding(edges.left, edges.top, edges.right, edges.bottom);
            // The child has already been measured inside all four safe edges.
            return WindowInsets.CONSUMED;
        }
        int left = insets.getSystemWindowInsetLeft(), top = insets.getSystemWindowInsetTop();
        int right = insets.getSystemWindowInsetRight(), bottom = insets.getSystemWindowInsetBottom();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            android.graphics.Insets gestures = insets.getSystemGestureInsets();
            left = Math.max(left, gestures.left);
            top = Math.max(top, gestures.top);
            right = Math.max(right, gestures.right);
            bottom = Math.max(bottom, gestures.bottom);
        }
        parent.setPadding(left, top, right, bottom);
        return insets.consumeSystemWindowInsets();
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        safeFrame = new FrameLayout(this);
        safeFrame.setBackgroundColor(Color.rgb(12, 27, 53));
        safeFrame.setOnApplyWindowInsetsListener(GameActivity::placeContent);
        game = new WebView(this);
        game.setBackgroundColor(Color.rgb(12, 27, 53));
        game.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings settings = game.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setJavaScriptEnabled(true);
        settings.setBlockNetworkLoads(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSupportMultipleWindows(false);
        game.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView page, WebResourceRequest request) {
                return !ENTRY.equals(request.getUrl().toString());
            }

            @Override public void onPageFinished(WebView page, String url) {
                if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0
                        && getIntent().getBooleanExtra("verifyGame", false)) {
                    page.postDelayed(() -> verifyStartup(page), 1500);
                }
            }
        });
        safeFrame.addView(game, new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        setContentView(safeFrame);
        try (InputStream stream = getAssets().open("game.html")) {
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            byte[] block = new byte[16384];
            int length;
            while ((length = stream.read(block)) != -1) bytes.write(block, 0, length);
            game.loadDataWithBaseURL(ENTRY, bytes.toString("UTF-8"), "text/html", null, ENTRY);
        } catch (IOException e) {
            throw new IllegalStateException("Missing game.html", e);
        }
    }

    // Only the explicit debug launch reads a fixed set of presentation facts.
    // The test runner can fetch this private file with adb run-as.
    private void verifyStartup(WebView page) {
        if (game != page || isFinishing()) return;
        String query = "(()=>{const c=document.querySelector('canvas'),"
            + "e=document.querySelector('[role=alert]:not([hidden]),#error:not([hidden])');"
            + "return {title:document.title,width:c?c.width:0,height:c?c.height:0,"
            + "touch:document.querySelectorAll('[data-control]').length,"
            + "error:e?e.textContent:'',wasm:typeof WebAssembly==='object'}})()";
        page.evaluateJavascript(query, result -> {
            try (FileOutputStream stream = openFileOutput("startup.json", MODE_PRIVATE)) {
                if (result != null) stream.write(result.getBytes(StandardCharsets.UTF_8));
            } catch (IOException e) {
                Log.e("Veyra", "Could not write startup report", e);
            }
        });
    }

    @Override public void onConfigurationChanged(Configuration config) {
        super.onConfigurationChanged(config);
        if (safeFrame != null) safeFrame.requestApplyInsets();
    }

    @Override protected void onPause() {
        if (game != null) {
            game.evaluateJavascript("window.dispatchEvent(new Event('blur'))", null);
            game.onPause();
        }
        super.onPause();
    }

    @Override protected void onResume() {
        super.onResume();
        if (game != null) game.onResume();
    }

    @Override protected void onDestroy() {
        if (game != null) {
            safeFrame.removeView(game);
            game.destroy();
            game = null;
        }
        super.onDestroy();
    }
}

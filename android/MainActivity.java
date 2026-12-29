package com.pradipayogananda.nyala;

import android.app.Activity;
import android.graphics.Rect;
import android.media.AudioManager;
import android.os.Build;
import android.os.Bundle;
import android.view.Display;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.window.OnBackInvokedDispatcher;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.List;

/** Membuka game di WebView sepenuh layar. Setiap file yang diminta halamannya dibaca dari dalam APK, tanpa server dan internet. */
public class MainActivity extends Activity {
  // Alamat khusus dari Android untuk isi aplikasi. Jangan diganti: simpanan game terikat ke alamat ini.
  private static final String HOST = "appassets.androidplatform.net";
  private WebView web;

  @Override
  protected void onCreate(Bundle state) {
    super.onCreate(state);
    setVolumeControlStream(AudioManager.STREAM_MUSIC); // tombol volume HP selalu mengatur suara game
    web = new WebView(this);
    web.setBackgroundColor(getColor(R.color.malam));
    web.setKeepScreenOn(true);
    WebSettings settings = web.getSettings();
    settings.setJavaScriptEnabled(true);
    settings.setDomStorageEnabled(true);
    settings.setTextZoom(100); // tata letaknya sudah pas; ukuran huruf HP yang besar akan merusaknya
    settings.setMediaPlaybackRequiresUserGesture(false); // musik judul terdengar tanpa menunggu sentuhan
    web.setWebViewClient(new Files());
    web.addJavascriptInterface(new Bridge(), "Android");
    if (Build.VERSION.SDK_INT >= 29) {
      // Jempol yang bergeser dari tepi layar menggerakkan Hossei, bukan memicu gestur Kembali
      web.addOnLayoutChangeListener((view, left, top, right, bottom, a, b, c, d) ->
        view.setSystemGestureExclusionRects(List.of(new Rect(0, 0, right - left, bottom - top))));
    }
    if (Build.VERSION.SDK_INT >= 33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
    setContentView(web);
    fillScreen();
    steadyScreen();
    web.loadUrl("https://" + HOST + "/index.html");
  }

  /** Yang bisa dipanggil game lewat window.Android. */
  private class Bridge {
    @JavascriptInterface
    public void exit() {
      runOnUiThread(MainActivity.this::finishAndRemoveTask);
    }
  }

  private class Files extends WebViewClient {
    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
      if (!HOST.equals(request.getUrl().getHost())) return null;
      String path = request.getUrl().getPath().substring(1);
      try {
        return new WebResourceResponse(typeOf(path), "utf-8", getAssets().open(path));
      } catch (IOException missing) {
        return new WebResourceResponse("text/plain", "utf-8", 404, "Tidak ada", null, new ByteArrayInputStream(new byte[0]));
      }
    }

    /** Android menutup halaman yang lama di latar belakang kalau memorinya habis: mulai lagi, jangan ikut mati. */
    @Override
    public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
      recreate();
      return true;
    }
  }

  private static String typeOf(String path) {
    switch (path.substring(path.lastIndexOf('.') + 1)) {
      case "html": return "text/html";
      case "css": return "text/css";
      case "js": return "text/javascript";
      case "json": return "application/json";
      default: return "application/octet-stream";
    }
  }

  /** Tombol Kembali jadi Esc di dalam game. Kalau game tidak memakainya, aplikasinya ke latar belakang tanpa kehilangan permainan. */
  private void back() {
    web.evaluateJavascript("dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', cancelable: true }))", (free) -> {
      if (free.equals("true")) moveTaskToBack(true);
    });
  }

  @Override
  @SuppressWarnings("deprecation")
  public void onBackPressed() { // Android 12 ke bawah
    back();
  }

  /** Sembunyikan bilah status dan navigasi. Usapan dari tepi atas atau bawah memunculkannya sebentar. */
  @SuppressWarnings("deprecation")
  private void fillScreen() {
    web.setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
      | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
  }

  /** Minta layar 60 Hz. Gamenya menggambar 60 kali per detik, jadi di layar 90 atau 120 Hz iramanya tidak rata dan tenaganya terbuang. */
  @SuppressWarnings("deprecation")
  private void steadyScreen() {
    WindowManager.LayoutParams look = getWindow().getAttributes();
    for (Display.Mode mode : getWindowManager().getDefaultDisplay().getSupportedModes()) {
      if (Math.abs(mode.getRefreshRate() - 60) < 1) look.preferredRefreshRate = mode.getRefreshRate(); // sebelum Android 14 harus persis salah satu yang ada
    }
    getWindow().setAttributes(look);
  }

  @Override
  public void onWindowFocusChanged(boolean focused) {
    super.onWindowFocusChanged(focused);
    if (focused) fillScreen();
  }

  @Override
  protected void onPause() {
    super.onPause();
    web.onPause();
  }

  @Override
  protected void onResume() {
    super.onResume();
    web.onResume();
  }

  @Override
  protected void onDestroy() {
    super.onDestroy();
    web.destroy();
  }
}

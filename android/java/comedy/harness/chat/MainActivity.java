// Comedy Chat: Comedy Harness' own page in Android's web view, with its server in a frame beside it (android/web/engine.js).
// This shows the page and hands over the app's files; what only Android can do is in Phone.java and Net.java.
package comedy.harness.chat;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.view.WindowInsets;
import android.webkit.ConsoleMessage;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;

public class MainActivity extends Activity {
  // An address of the app's own, which nothing on the internet answers: Google keeps this name for that.
  static final String HOST = "appassets.androidplatform.net";
  static final String HOME = "https://" + HOST + "/";
  static final String TAG = "ComedyChat";
  private static final Map<String, String> TYPES = new HashMap<>();
  static {
    String[] t = {"html", "text/html", "js", "text/javascript", "mjs", "text/javascript", "css", "text/css", "json", "application/json", "svg", "image/svg+xml", "png", "image/png", "webp", "image/webp", "jpg", "image/jpeg", "ico", "image/x-icon", "woff2", "font/woff2", "wasm", "application/wasm", "txt", "text/plain", "md", "text/plain"};
    for (int i = 0; i < t.length; i += 2) TYPES.put(t[i], t[i + 1]);
  }
  private WebView web;
  private Phone phone;

  @Override protected void onCreate(Bundle saved) {
    super.onCreate(saved);
    phone = new Phone(this);
    web = new WebView(this);
    web.setBackgroundColor(Color.rgb(0x1f, 0x1f, 0x1f));
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setAllowFileAccess(false); s.setAllowContentAccess(false); s.setTextZoom(100); s.setMediaPlaybackRequiresUserGesture(false);
    if ((getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
    web.addJavascriptInterface(phone, "ComedyPhone");
    web.setWebViewClient(new Pages());
    web.setWebChromeClient(new WebChromeClient() {
      // Attaching files, and Import All: Android's window to pick them with
      @Override public boolean onShowFileChooser(WebView v, android.webkit.ValueCallback<Uri[]> done, FileChooserParams how) {
        if (picking != null) picking.onReceiveValue(null); picking = done; Intent i = how.createIntent().addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_ALLOW_MULTIPLE, how.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
        if (i.getType() == null || i.getType().isEmpty() || !i.getType().contains("/")) i.setType("*/*");
        try { startActivityForResult(i, PICK); return true; } catch (ActivityNotFoundException e) { picking = null; return false; }
      }
      @Override public boolean onConsoleMessage(ConsoleMessage m) { Log.println(m.messageLevel() == ConsoleMessage.MessageLevel.ERROR ? Log.ERROR : Log.INFO, TAG, m.message() + " (" + m.sourceId() + ":" + m.lineNumber() + ")"); return true; }
    });
    // The page ends above the keyboard and the bars of the system.
    web.setOnApplyWindowInsetsListener((v, in) -> {
      if (Build.VERSION.SDK_INT >= 30) { Insets i = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime()); ((android.view.View) v.getParent()).setPadding(i.left, i.top, i.right, i.bottom); return WindowInsets.CONSUMED; }
      return in;
    });
    android.widget.FrameLayout box = new android.widget.FrameLayout(this); box.setBackgroundColor(Color.rgb(0x1f, 0x1f, 0x1f));
    box.addView(web, new android.widget.FrameLayout.LayoutParams(-1, -1)); setContentView(box);
    if (Build.VERSION.SDK_INT >= 33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
    link(getIntent()); web.loadUrl(HOME);
  }

  // Back closes what is on top in the page (public/phone.js); with nothing open, the app goes to the background.
  private void back() { web.evaluateJavascript("!!(window.__comedyBack && window.__comedyBack())", (r) -> { if (!"true".equals(r)) moveTaskToBack(true); }); }
  // The PC's QR code (lib/phone.js): the page asks before it connects (public/pcpane.js). It may still be starting.
  private void link(Intent i) {
    Uri u = i == null ? null : i.getData(); if (u == null || !"comedychat".equals(u.getScheme()) || !"pair".equals(u.getHost())) return;
    String js = "(function go(n) { if (window.__comedyPair) window.__comedyPair(" + org.json.JSONObject.quote(String.valueOf(u.getQueryParameter("u"))) + ", " + org.json.JSONObject.quote(String.valueOf(u.getQueryParameter("s"))) + "); else if (n) setTimeout(function () { go(n - 1); }, 500); })(60)";
    if (web.getUrl() == null) waiting = js; else web.evaluateJavascript(js, null);
  }
  private String waiting;
  private static final int PICK = 1; private android.webkit.ValueCallback<Uri[]> picking;
  @Override protected void onActivityResult(int which, int result, Intent got) {
    super.onActivityResult(which, result, got);
    if (which > Saves.FIRST) { phone.saves.answer(which, result == RESULT_OK && got != null ? got.getData() : null); return; }
    if (which != PICK || picking == null) return; Uri[] list = null;
    if (result == RESULT_OK && got != null) { if (got.getClipData() != null) { list = new Uri[got.getClipData().getItemCount()]; for (int i = 0; i < list.length; i++) list[i] = got.getClipData().getItemAt(i).getUri(); } else if (got.getData() != null) list = new Uri[] {got.getData()}; }
    picking.onReceiveValue(list); picking = null;
  }
  @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); link(i); }

  @Override public void onBackPressed() { back(); }
  @Override protected void onDestroy() { phone.net.stopAll(); web.destroy(); super.onDestroy(); }

  private class Pages extends WebViewClient {
    @Override public void onPageFinished(WebView v, String url) { if (waiting != null) { String js = waiting; waiting = null; v.evaluateJavascript(js, null); } }
    @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest q) {
      Uri u = q.getUrl(); if (!HOST.equals(u.getHost())) return none(); // the page itself never asks the internet
      String p = u.getPath(); if (p == null || p.isEmpty() || p.equals("/")) { if (q.isForMainFrame()) phone.newPage(); p = "/index.html"; }
      if (p.startsWith("/__net/")) return answer("application/octet-stream", phone.net.answer(p.substring(7)));
      if (p.startsWith("/api/") || p.startsWith("/web-image/")) { // a tag on the page asks the server: page.js brings its answer
        if (!"GET".equals(q.getMethod())) return none(); String id = phone.net.waitFor(); String js = "window.__comedyGet && window.__comedyGet(" + org.json.JSONObject.quote(id) + ", " + org.json.JSONObject.quote(p + (u.getEncodedQuery() == null ? "" : "?" + u.getEncodedQuery())) + ")";
        runOnUiThread(() -> web.evaluateJavascript(js, null)); return new WebResourceResponse(p.endsWith(".svg") ? "image/svg+xml" : "image/png", null, phone.net.answer(id)); // (the web view looks for itself what kind of picture it is)
      }
      try { return answer(typeOf(p), getAssets().open(assetOf(p))); } catch (IOException e) { return none(); }
    }
    @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest q) {
      if (HOST.equals(q.getUrl().getHost())) return false;
      String scheme = q.getUrl().getScheme();
      if (q.isForMainFrame() && ("https".equals(scheme) || "http".equals(scheme) || "mailto".equals(scheme))) { try { startActivity(new Intent(Intent.ACTION_VIEW, q.getUrl()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (ActivityNotFoundException e) { Log.w(TAG, "No app opens " + q.getUrl()); } }
      return true;
    }
  }

  // Where a path of the page is in the app: the phone's side in web/, the server in app/, the page in app/public/, and the
  // few files that are made for the app in page/ (android/build.mjs).
  static String assetOf(String p) {
    if (p.contains("..")) return "none";
    if (p.equals("/index.html") || p.equals("/lib/router.js") || p.equals("/__app/files.js") || p.equals("/__app/page-all.js") || p.equals("/__app/server-all.js")) return "page" + p;
    if (p.startsWith("/__app/")) return "web/" + p.substring(7);
    if (p.startsWith("/engine/")) return "app/" + p.substring(8);
    return "app/public" + p;
  }
  static String typeOf(String p) { String t = TYPES.get(p.substring(p.lastIndexOf('.') + 1).toLowerCase(java.util.Locale.ROOT)); return t == null ? "application/octet-stream" : t; }
  static WebResourceResponse answer(String type, InputStream body) {
    Map<String, String> h = new HashMap<>(); h.put("Cache-Control", "no-store"); h.put("X-Content-Type-Options", "nosniff");
    return new WebResourceResponse(type, type.startsWith("text/") || type.endsWith("json") ? "utf-8" : null, 200, "OK", h, body);
  }
  static WebResourceResponse none() { return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", Collections.emptyMap(), new ByteArrayInputStream(new byte[0])); }
}

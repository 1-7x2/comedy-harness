// Comedy Chat: Comedy Harness' own page in Android's web view, with its server in a frame beside it (android/web/engine.js).
// This shows the page and hands over the app's files; what only Android can do is in Phone.java and Net.java.
package comedy.harness.chat;

import android.app.Activity;
import android.app.LocaleManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.res.Configuration;
import android.content.res.Resources;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.LocaleList;
import android.util.Log;
import android.view.ActionMode;
import android.view.Menu;
import android.view.MenuItem;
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
import java.util.Locale;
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
    speak(); phone = new Phone(this);
    web = new Words(this); speak(); // (again: a phone before Android 13 forgets it when its first web view is made)
    web.setBackgroundColor(Color.rgb(0x1f, 0x1f, 0x1f));
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setAllowFileAccess(false); s.setAllowContentAccess(false); s.setTextZoom(100); s.setMediaPlaybackRequiresUserGesture(false);
    if ((getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
    web.addJavascriptInterface(phone, "ComedyPhone");
    web.setWebViewClient(new Pages());
    web.setWebChromeClient(new WebChromeClient() {
      // Attaching files, and Import All: Android's window to pick them with
      @Override public boolean onShowFileChooser(WebView v, android.webkit.ValueCallback<Uri[]> done, FileChooserParams how) {
        if (picking != null) picking.onReceiveValue(null); picking = done; photo = null; boolean many = how.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE; Intent i = how.isCaptureEnabled() ? camera() : photos(how, many);
        if (i == null) { i = how.createIntent().addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_ALLOW_MULTIPLE, many); if (i.getType() == null || i.getType().isEmpty() || !i.getType().contains("/")) i.setType("*/*"); }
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
    Files.tidy(this); if (saved == null) link(getIntent()); web.loadUrl(HOME);
  }

  // ---- The language. What Android itself writes in here (its bar at highlighted text, the window of a list or a date) was in the phone's
  // language: "Ask About This | Salin | Pilih semua" (2027-01-01). Now it is in the one chosen in Comedy Chat, which the page tells
  // (public/phoneways.js) and which is kept for the next start. The windows of Android and of other apps (where to save, what to share with) stay the phone's own.
  private void speak() {
    String lang = starts().getString("lang", ""); if (lang.isEmpty()) return; LocaleManager own = Build.VERSION.SDK_INT >= 33 ? getSystemService(LocaleManager.class) : null;
    LocaleList list = languageOf(lang, own != null ? own.getSystemLocales() : Resources.getSystem().getConfiguration().getLocales());
    if (web != null && Build.VERSION.SDK_INT >= 27) web.setTextClassifier(list.isEmpty() ? null : android.view.textclassifier.TextClassifier.NO_OP); // (Google's own suggestion in that bar, "Terjemahkan", is always in the phone's language)
    if (own != null) { if (!own.getApplicationLocales().equals(list)) own.setApplicationLocales(list); return; } // (Android keeps it for the whole app)
    LocaleList now = list.isEmpty() ? Resources.getSystem().getConfiguration().getLocales() : list; LocaleList.setDefault(now);
    for (Resources r : new Resources[] {getResources(), getApplicationContext().getResources()}) { Configuration c = new Configuration(r.getConfiguration()); c.setLocales(now); r.updateConfiguration(c, r.getDisplayMetrics()); }
  }
  void language(String lang) { starts().edit().putString("lang", lang).apply(); runOnUiThread(this::speak); }
  // The chosen language, in the way of the phone's country (18.05 or 6:05 PM). Empty: the phone speaks it already, so its own way stays.
  static LocaleList languageOf(String lang, LocaleList phone) {
    Locale chosen = Locale.forLanguageTag(lang); Locale own = phone.isEmpty() ? Locale.US : phone.get(0); if (!chosen.getCountry().isEmpty()) return new LocaleList(chosen); // (Chinese: simplified, whatever the phone writes)
    if (chosen.getLanguage().equals(own.getLanguage())) return LocaleList.getEmptyLocaleList();
    try { return new LocaleList(new Locale.Builder().setLanguage(chosen.getLanguage()).setRegion(own.getCountry()).build()); } catch (java.util.IllformedLocaleException e) { return new LocaleList(chosen); }
  }
  @Override public void onConfigurationChanged(Configuration c) { super.onConfigurationChanged(c); if (Build.VERSION.SDK_INT < 33) speak(); } // (the phone was turned, or its own language changed)

  // ---- A start that doesn't get there. Whatever the reason was, only a force stop helped: Back leaves the app as it is, and it was as
  // stuck when it was opened again. Now it does that by itself: when the page doesn't say that it is up (public/app.js), or doesn't answer
  // when you come back to it, the app starts anew. If that was just tried, it asks first, so it can't go round in circles.
  private static final long START = 30000; private static final long REPLY = 20000; private static final long AGAIN = 5 * 60000;
  private boolean up; private boolean lost; private boolean shown; private final android.os.Handler watch = new android.os.Handler(android.os.Looper.getMainLooper());
  private android.content.SharedPreferences starts() { return getSharedPreferences("starts", MODE_PRIVATE); }
  // From the page, once it is there: and the words for the question below in the app's language, for the time it isn't.
  void up(org.json.JSONObject d) {
    android.content.SharedPreferences.Editor e = starts().edit().remove("at"); for (String k : new String[] {"say", "again", "wait"}) if (!d.optString(k).isEmpty()) e.putString(k, d.optString(k)); e.apply();
    runOnUiThread(() -> { up = true; watch.removeCallbacksAndMessages(null); });
  }
  private void look() {
    watch.removeCallbacksAndMessages(null); if (!up) { watch.postDelayed(this::stuck, START); return; }
    boolean[] said = {false}; web.evaluateJavascript("1", (v) -> said[0] = true); watch.postDelayed(() -> { if (!said[0]) stuck(); }, REPLY);
  }
  private void stuck() {
    watch.removeCallbacksAndMessages(null); if (away || isFinishing()) return; Log.w(TAG, up ? "The page doesn’t answer any more" : "The page didn’t start");
    if (System.currentTimeMillis() - starts().getLong("at", 0) > AGAIN) { anew(); return; } if (shown) return; shown = true;
    android.app.AlertDialog ask = new android.app.AlertDialog.Builder(this).setMessage(starts().getString("say", "Comedy Chat doesn’t start.")).setCancelable(false).setPositiveButton(starts().getString("again", "Start Again"), (w, n) -> anew()).setNegativeButton(starts().getString("wait", "Wait"), (w, n) -> { shown = false; look(); }).show(); for (int b : new int[] {android.app.AlertDialog.BUTTON_POSITIVE, android.app.AlertDialog.BUTTON_NEGATIVE}) ask.getButton(b).setAllCaps(false);
  }
  @android.annotation.SuppressLint("ApplySharedPref") // (it has to be written before the program ends)
  private void anew() { starts().edit().putLong("at", System.currentTimeMillis()).commit(); startActivity(Intent.makeRestartActivityTask(getComponentName())); Runtime.getRuntime().exit(0); }
  // Something new for the page from the internet (Net.java)
  void news(int id) { runOnUiThread(() -> { if (!lost && !isDestroyed()) web.evaluateJavascript("window.__comedyNews && window.__comedyNews(" + id + ")", null); }); }

  // The page, with "Ask About This" in the bar Android shows at highlighted text, beside Copy. The page says when, and what it is
  // called in its language (public/quotes.js).
  private static class Words extends WebView {
    private static final int ASK = 0x00c0edee; private String ask = "";
    Words(android.content.Context c) { super(c); }
    @Override public ActionMode startActionMode(ActionMode.Callback cb) { return super.startActionMode(new Bar(cb)); }
    @Override public ActionMode startActionMode(ActionMode.Callback cb, int type) { return super.startActionMode(new Bar(cb), type); }
    private class Bar extends ActionMode.Callback2 {
      private final ActionMode.Callback own; private boolean open = true;
      Bar(ActionMode.Callback cb) { own = cb; ask = ""; }
      private void look(ActionMode m) {
        evaluateJavascript("window.__comedyQuote ? window.__comedyQuote() : ''", (v) -> {
          String now = ""; try { now = String.valueOf(new org.json.JSONTokener(v).nextValue()); } catch (org.json.JSONException e) { /* nothing to ask about */ }
          if (open && !now.equals(ask)) { ask = now; m.invalidate(); }
        });
      }
      @Override public boolean onCreateActionMode(ActionMode m, Menu menu) { return own.onCreateActionMode(m, menu); }
      @Override public boolean onPrepareActionMode(ActionMode m, Menu menu) {
        boolean changed = own.onPrepareActionMode(m, menu); menu.removeItem(ASK);
        if (!ask.isEmpty()) menu.add(Menu.NONE, ASK, Menu.NONE, ask).setShowAsAction(MenuItem.SHOW_AS_ACTION_ALWAYS);
        look(m); return changed || !ask.isEmpty();
      }
      @Override public boolean onActionItemClicked(ActionMode m, MenuItem i) {
        if (i.getItemId() != ASK) return own.onActionItemClicked(m, i);
        evaluateJavascript("window.__comedyQuote && window.__comedyQuote(true)", (v) -> m.finish()); return true; // (the bar goes after that: with it goes what is highlighted)
      }
      @Override public void onDestroyActionMode(ActionMode m) { open = false; own.onDestroyActionMode(m); }
      @Override public void onGetContentRect(ActionMode m, android.view.View v, android.graphics.Rect r) { if (own instanceof ActionMode.Callback2) ((ActionMode.Callback2) own).onGetContentRect(m, v, r); else super.onGetContentRect(m, v, r); }
    }
  }

  // Back closes what is on top in the page (public/phone.js); with nothing open, the app goes to the background.
  private void back() { web.evaluateJavascript("!!(window.__comedyBack && window.__comedyBack())", (r) -> { if (!"true".equals(r)) moveTaskToBack(true); }); }
  // The PC's QR code (lib/phone.js): the page asks before it connects (public/pcpane.js). It may still be starting.
  private void link(Intent i) {
    if (i == null) return; String chat = i.getStringExtra("chat"); if (chat != null && !chat.isEmpty()) { tell("__comedyOpenChat", org.json.JSONObject.quote(chat)); return; } // (a notification of ours: Work.java)
    if (Intent.ACTION_SEND.equals(i.getAction()) || Intent.ACTION_SEND_MULTIPLE.equals(i.getAction())) { shared(i); return; }
    Uri u = i.getData(); if (u == null || !"comedychat".equals(u.getScheme()) || !"pair".equals(u.getHost())) return;
    tell("__comedyPair", org.json.JSONObject.quote(String.valueOf(u.getQueryParameter("u"))) + ", " + org.json.JSONObject.quote(String.valueOf(u.getQueryParameter("s"))));
  }
  // Calls a function of the page, as soon as it is there: the page may still be starting.
  private void tell(String what, String with) {
    String js = "(function go(n) { if (window." + what + ") window." + what + "(" + with + "); else if (n) setTimeout(function () { go(n - 1); }, 500); })(60)";
    runOnUiThread(() -> { if (there) web.evaluateJavascript(js, null); else waiting.add(js); });
  }
  // Shared from another app: its text, and its files as copies of our own, as the right to read them ends with that app's window.
  private void shared(Intent i) {
    CharSequence text = i.getCharSequenceExtra(Intent.EXTRA_TEXT); java.util.List<Uri> list = new java.util.ArrayList<>(); android.content.ClipData c = i.getClipData();
    if (c != null) for (int n = 0; n < c.getItemCount() && n < 20; n++) if (c.getItemAt(n).getUri() != null) list.add(c.getItemAt(n).getUri());
    if (list.isEmpty()) { Object one = i.getExtras() == null ? null : i.getExtras().get(Intent.EXTRA_STREAM); if (one instanceof Uri) list.add((Uri) one); }
    new Thread(() -> {
      org.json.JSONArray files = new org.json.JSONArray(); java.io.File dir = new java.io.File(Files.shared(this), "in-" + System.currentTimeMillis()); dir.mkdirs();
      for (Uri u : list) {
        if (!"content".equals(u.getScheme())) continue; String name = "file"; try (android.database.Cursor q = getContentResolver().query(u, new String[] {android.provider.OpenableColumns.DISPLAY_NAME}, null, null, null)) { if (q != null && q.moveToFirst() && q.getString(0) != null) name = q.getString(0); } catch (RuntimeException e) { /* it has no name to tell */ }
        String type = getContentResolver().getType(u); name = name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_"); if (name.startsWith(".")) name = "_" + name; if (!name.contains(".") && type != null) { String end = android.webkit.MimeTypeMap.getSingleton().getExtensionFromMimeType(type); if (end != null) name += "." + end; }
        java.io.File to = new java.io.File(dir, files.length() + "-" + name); byte[] x = new byte[65536];
        try (InputStream in = getContentResolver().openInputStream(u); java.io.FileOutputStream out = new java.io.FileOutputStream(to)) { long all = 0; for (int n; (n = in.read(x)) > 0;) { all += n; if (all > 300L << 20) throw new IOException("too big"); out.write(x, 0, n); } files.put(new org.json.JSONObject().put("path", to.getPath()).put("name", name).put("type", type == null ? "" : type)); }
        catch (IOException | org.json.JSONException | RuntimeException e) { Log.w(TAG, "Not taken: " + e.getMessage()); to.delete(); }
      }
      tell("__comedyShared", org.json.JSONObject.quote(text == null ? "" : text.toString()) + ", " + files);
    }).start();
  }
  // A reply as a PDF: Android's own print window, with "Save as PDF" and the printers there are. The page runs no scripts, and has the
  // app's own files (its fonts and styles) and nothing from the internet.
  private WebView printed; // (kept until the next one: Android still draws from it)
  void print(String title, String html) {
    runOnUiThread(() -> {
      WebView v = new WebView(this); printed = v;
      v.setWebViewClient(new WebViewClient() {
        private boolean once; @Override public boolean onRenderProcessGone(WebView w, android.webkit.RenderProcessGoneDetail d) { printed = null; return true; } // (the page's own process, too: Pages does the rest)
        @Override public WebResourceResponse shouldInterceptRequest(WebView w, WebResourceRequest q) { if (q.isForMainFrame()) return null; Uri u = q.getUrl(); if (!HOST.equals(u.getHost()) || u.getPath() == null) return none(); try { return answer(typeOf(u.getPath()), getAssets().open(assetOf(u.getPath()))); } catch (IOException e) { return none(); } }
        @Override public void onPageFinished(WebView w, String url) { if (once) return; once = true; getSystemService(android.print.PrintManager.class).print(title, w.createPrintDocumentAdapter(title), new android.print.PrintAttributes.Builder().build()); }
      });
      v.loadDataWithBaseURL(HOME, html, "text/html", "utf-8", null);
    });
  }
  // The list of apps to share with, without this one
  Intent offer(Intent i) { return Intent.createChooser(i, null).putExtra(Intent.EXTRA_EXCLUDE_COMPONENTS, new android.content.ComponentName[] {getComponentName()}); }
  // Another app's window. false: no app on this phone does that.
  boolean go(Intent i) { try { startActivity(i); return true; } catch (ActivityNotFoundException e) { return false; } }

  // Leaving while an answer is being written: Work.java keeps it going. Coming back the first time after that, Android asks whether
  // Comedy Chat may show notifications; without them it works all the same, only silently.
  private boolean away; private boolean left; private final android.os.Handler later = new android.os.Handler(android.os.Looper.getMainLooper());
  boolean away() { return away; }
  @Override protected void onPause() { super.onPause(); away = true; watch.removeCallbacksAndMessages(null); String[] w = phone.work; if (w != null) { left = true; Work.start(this, w[0], w[1], w[2]); } }
  @Override protected void onResume() {
    super.onResume(); away = false; if (lost) { recreate(); return; } look(); later.removeCallbacksAndMessages(null); Work.stop(this); getSystemService(android.app.NotificationManager.class).cancelAll();
    android.content.SharedPreferences own = getSharedPreferences("asked", MODE_PRIVATE); if (!left || Build.VERSION.SDK_INT < 33 || own.getBoolean("notify", false) || checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) == android.content.pm.PackageManager.PERMISSION_GRANTED) return;
    own.edit().putBoolean("notify", true).apply(); requestPermissions(new String[] {android.Manifest.permission.POST_NOTIFICATIONS}, ASKED);
  }
  void workDone() { runOnUiThread(() -> { if (away) later.postDelayed(() -> Work.stop(this), 8000); }); } // (a moment to save the chat)
  // A field that takes pictures and videos only (setUpPhone in public/phone.js): Android's own photo picker, which shows them and gives the
  // app nothing but what is picked. Before Android 13 the apps that have photos are offered.
  private static Intent photos(WebChromeClient.FileChooserParams how, boolean many) {
    String[] kinds = how.getAcceptTypes(); if (kinds == null || kinds.length == 0) return null;
    for (String k : kinds) if (!k.startsWith("image/") && !k.startsWith("video/")) return null;
    if (Build.VERSION.SDK_INT < 33) return new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType(kinds.length == 1 ? kinds[0] : "*/*").putExtra(Intent.EXTRA_MIME_TYPES, kinds).putExtra(Intent.EXTRA_ALLOW_MULTIPLE, many);
    Intent i = new Intent(android.provider.MediaStore.ACTION_PICK_IMAGES); if (many) i.putExtra(android.provider.MediaStore.EXTRA_PICK_IMAGES_MAX, Math.min(20, android.provider.MediaStore.getPickImagesMaxLimit())); return i;
  }
  // The camera, for one photo. It writes into a file of ours, so no permission is needed.
  private Uri photo;
  private Intent camera() {
    try { photo = Files.of(this, new java.io.File(Files.shared(this), "photo-" + new java.text.SimpleDateFormat("yyyyMMdd-HHmmss", java.util.Locale.ROOT).format(new java.util.Date()) + ".jpg")); } catch (IOException e) { return null; }
    Intent i = new Intent(android.provider.MediaStore.ACTION_IMAGE_CAPTURE).putExtra(android.provider.MediaStore.EXTRA_OUTPUT, photo).addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION); i.setClipData(android.content.ClipData.newRawUri("", photo)); return i;
  }
  private boolean there; private final java.util.List<String> waiting = new java.util.ArrayList<>(); // what was asked for before the page was there
  private static final int ASKED = 2; private static final int PICK = 1; private android.webkit.ValueCallback<Uri[]> picking;
  @Override protected void onActivityResult(int which, int result, Intent got) {
    super.onActivityResult(which, result, got);
    if (which > Saves.FIRST) { phone.saves.answer(which, result == RESULT_OK && got != null ? got.getData() : null); return; }
    if (which != PICK || picking == null) return; Uri[] list = null;
    if (result == RESULT_OK && photo != null) list = new Uri[] {photo};
    else if (result == RESULT_OK && got != null) { if (got.getClipData() != null) { list = new Uri[got.getClipData().getItemCount()]; for (int i = 0; i < list.length; i++) list[i] = got.getClipData().getItemAt(i).getUri(); } else if (got.getData() != null) list = new Uri[] {got.getData()}; }
    picking.onReceiveValue(list); picking = null;
  }
  @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); link(i); }

  @Override public void onBackPressed() { back(); }
  @Override protected void onDestroy() { watch.removeCallbacksAndMessages(null); Work.stop(this); phone.speaker.close(); phone.net.stopAll(); web.destroy(); super.onDestroy(); }

  private class Pages extends WebViewClient {
    // Android ended the web view's own process, as it does with what nobody looks at when memory gets short. Unanswered, it ends the whole app.
    @Override public boolean onRenderProcessGone(WebView v, android.webkit.RenderProcessGoneDetail d) { if (v != web) return false; Log.w(TAG, "The web view’s process ended" + (d.didCrash() ? " with an error" : "")); lost = true; up = false; there = false; if (!away) recreate(); return true; }
    @Override public void onPageFinished(WebView v, String url) { there = true; for (String js : waiting) v.evaluateJavascript(js, null); waiting.clear(); }
    @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest q) {
      Uri u = q.getUrl(); if (!HOST.equals(u.getHost())) return none(); // the page itself never asks the internet
      String p = u.getPath(); if (p == null || p.isEmpty() || p.equals("/")) { if (q.isForMainFrame()) phone.newPage(); p = "/index.html"; }
      if (p.equals("/__failed")) { runOnUiThread(() -> { if (!up) stuck(); }); return none(); } // (page.js: its server didn't start)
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

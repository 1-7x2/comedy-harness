// What the server in the page asks of Android: files, checksums, unzipping, requests to other addresses. The other side is
// android/web/node/phone.js, and android/dev.mjs plays this on a PC: a change goes into both.
package comedy.harness.chat;

import android.app.ActivityManager;
import android.content.Context;
import android.os.Build;
import android.os.StatFs;
import android.system.ErrnoException;
import android.system.Os;
import android.system.OsConstants;
import android.system.StructStat;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import java.io.ByteArrayOutputStream;
import java.io.EOFException;
import java.io.File;
import java.io.FileDescriptor;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.RandomAccessFile;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.zip.DataFormatException;
import java.util.zip.Deflater;
import java.util.zip.GZIPInputStream;
import java.util.zip.GZIPOutputStream;
import java.util.zip.Inflater;
import javax.crypto.Cipher;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

public class Phone {
  final Net net;
  private final Knock knock = new Knock();
  private final Context app; private String key = ""; private boolean given;
  final Saves saves; final Speaker speaker; private final MainActivity main;
  volatile String[] work; // { title, text, chat } while an answer is being written (Work.java)
  Phone(MainActivity app) { this.app = app; main = app; net = new Net(app::news); saves = new Saves(app); speaker = new Speaker(app); newPage(); }

  // Every frame of the page sees this object, also one with a page an AI wrote. The key is given out once for each start of
  // the page, and the server's frame is there first.
  synchronized void newPage() { key = Base64.encodeToString(random(24), Base64.NO_WRAP); given = false; net.stopAll(); }
  @JavascriptInterface public synchronized String claim() { if (given) return ""; given = true; return key; }
  @JavascriptInterface public String call(String mine, String what, String json) {
    synchronized (this) { if (mine == null || !given || !MessageDigest.isEqual(mine.getBytes(StandardCharsets.UTF_8), key.getBytes(StandardCharsets.UTF_8))) return "{\"code\":\"EACCES\",\"message\":\"not allowed\"}"; }
    try {
      try { Object v = does(what, new JSONObject(json)); return new JSONObject().put("v", v == null ? JSONObject.NULL : v).toString(); }
      catch (ErrnoException e) { return wrong(OsConstants.errnoName(e.errno), e); }
      catch (Named e) { return wrong(e.code, e); }
      catch (IOException e) { Throwable t = e.getCause(); return wrong(t instanceof ErrnoException ? OsConstants.errnoName(((ErrnoException) t).errno) : "EIO", e); }
      catch (GeneralSecurityException | DataFormatException | RuntimeException e) { return wrong("EIO", e); }
    } catch (JSONException e) { return "{\"code\":\"EINVAL\",\"message\":\"json\"}"; }
  }
  private static String wrong(String code, Exception e) throws JSONException { return new JSONObject().put("code", code == null ? "EIO" : code).put("message", String.valueOf(e.getMessage())).toString(); }
  private static class Named extends IOException { final String code; Named(String code, String text) { super(text); this.code = code; } }

  private static byte[] b(String s) { return Base64.decode(s, Base64.DEFAULT); }
  private static String b(byte[] x) { return Base64.encodeToString(x, Base64.NO_WRAP); }
  private static byte[] random(int n) { byte[] r = new byte[n]; new SecureRandom().nextBytes(r); return r; }

  private Object does(String what, JSONObject d) throws JSONException, IOException, ErrnoException, GeneralSecurityException, DataFormatException {
    String p = d.optString("path");
    switch (what) {
      case "device": {
        ActivityManager.MemoryInfo m = new ActivityManager.MemoryInfo(); ((ActivityManager) app.getSystemService(Context.ACTIVITY_SERVICE)).getMemoryInfo(m);
        return new JSONObject().put("home", app.getFilesDir().getPath()).put("tmp", app.getCacheDir().getPath()).put("model", (Build.MANUFACTURER + " " + Build.MODEL).trim()).put("release", Build.VERSION.RELEASE).put("arch", Build.SUPPORTED_ABIS[0].startsWith("x86") ? "x64" : "arm64").put("ram", m.totalMem).put("free", m.availMem).put("cores", Runtime.getRuntime().availableProcessors());
      }
      case "networks": {
        JSONArray out = new JSONArray(); java.util.Enumeration<java.net.NetworkInterface> all = java.net.NetworkInterface.getNetworkInterfaces();
        while (all != null && all.hasMoreElements()) { java.net.NetworkInterface n = all.nextElement(); if (!n.isUp() || n.isLoopback()) continue; for (java.net.InterfaceAddress a : n.getInterfaceAddresses()) if (!a.getAddress().isLinkLocalAddress()) out.put(new JSONArray().put(n.getName()).put(a.getAddress().getHostAddress().split("%")[0])); }
        return out;
      }
      case "knock": return knock.start(d.getJSONArray("list"), d.getInt("ms"));
      case "knocked": return knock.opened(d.getInt("id"));
      case "asset": try (InputStream in = app.getAssets().open("app/" + p)) { return b(part(in, d.optLong("from"), d.optInt("len", -1))); }
      case "assetText": try (InputStream in = app.getAssets().open("app/" + p)) { return new String(part(in, 0, -1), StandardCharsets.UTF_8); }
      case "stat": return stats(Os.stat(p));
      case "lstat": return stats(Os.lstat(p));
      case "readdir": { String[] list = new File(p).list(); if (list == null) { StructStat s = Os.stat(p); throw new Named(OsConstants.S_ISDIR(s.st_mode) ? "EACCES" : "ENOTDIR", p); } JSONArray out = new JSONArray(); for (String n : list) { try { out.put(new JSONArray().put(n).put(kind(Os.lstat(p + "/" + n)))); } catch (ErrnoException e) { /* gone meanwhile */ } } return out; }
      case "read": { noFolder(p); try (FileInputStream in = new FileInputStream(p)) { long from = d.optLong("from"); if (from > 0) in.getChannel().position(from); return b(part(in, 0, d.optInt("len", -1))); } }
      case "readText": { noFolder(p); try (FileInputStream in = new FileInputStream(p)) { return new String(part(in, 0, -1), StandardCharsets.UTF_8); } }
      case "write": {
        byte[] x = d.has("text") ? d.getString("text").getBytes(StandardCharsets.UTF_8) : b(d.optString("data")); String flag = d.optString("flag", "w");
        int how = flag.equals("r+") ? OsConstants.O_WRONLY : OsConstants.O_WRONLY | OsConstants.O_CREAT | (flag.startsWith("a") ? OsConstants.O_APPEND : OsConstants.O_TRUNC) | (flag.contains("x") ? OsConstants.O_EXCL : 0);
        FileDescriptor fd = Os.open(p, how, 0600); try { if (flag.equals("r+")) Os.lseek(fd, d.optLong("pos"), OsConstants.SEEK_SET); for (int at = 0; at < x.length;) at += Os.write(fd, x, at, x.length - at); } finally { Os.close(fd); } return null;
      }
      case "mkdir": {
        if (!d.optBoolean("recursive")) { Os.mkdir(p, 0700); return null; }
        File f = new File(p); if (f.isDirectory()) return null; File first = f; while (first.getParentFile() != null && !first.getParentFile().exists()) first = first.getParentFile(); if (!f.mkdirs() && !f.isDirectory()) { Os.mkdir(p, 0700); } return first.getPath();
      }
      case "rm": { StructStat s; try { s = Os.lstat(p); } catch (ErrnoException e) { if (d.optBoolean("force") && e.errno == OsConstants.ENOENT) return null; throw e; } if (OsConstants.S_ISDIR(s.st_mode) && !d.optBoolean("recursive")) throw new Named("ERR_FS_EISDIR", p); remove(p); return null; }
      case "unlink": case "rmdir": { boolean dir = OsConstants.S_ISDIR(Os.lstat(p).st_mode); if (dir != what.equals("rmdir")) throw new Named(dir ? "EISDIR" : "ENOTDIR", p); Os.remove(p); return null; }
      case "rename": Os.rename(p, d.getString("to")); return null;
      case "copy": { noFolder(p); try (FileInputStream in = new FileInputStream(p); FileOutputStream out = new FileOutputStream(d.getString("to"))) { byte[] x = new byte[65536]; for (int n; (n = in.read(x)) > 0;) out.write(x, 0, n); } return null; }
      case "realpath": Os.stat(p); return new File(p).getCanonicalPath();
      case "readlink": return Os.readlink(p);
      case "symlink": Os.symlink(d.getString("to"), p); return null;
      case "chmod": Os.chmod(p, d.getInt("mode") & 0777); return null;
      case "utimes": Os.stat(p); new File(p).setLastModified(d.getLong("mtimeMs")); return null;
      case "truncate": try (RandomAccessFile f = new RandomAccessFile(p, "rw")) { f.setLength(d.getLong("size")); } return null;
      case "statfs": { StatFs s = new StatFs(p); return new JSONObject().put("bsize", s.getBlockSizeLong()).put("blocks", s.getBlockCountLong()).put("bfree", s.getFreeBlocksLong()).put("bavail", s.getAvailableBlocksLong()); }
      case "digest": return b(MessageDigest.getInstance(sha(d.getString("alg"))).digest(b(d.getString("data"))));
      case "hmac": { String a = "Hmac" + d.getString("alg").toUpperCase(java.util.Locale.ROOT); Mac m = Mac.getInstance(a); byte[] k = b(d.getString("key")); m.init(new SecretKeySpec(k.length == 0 ? new byte[1] : k, a)); return b(m.doFinal(b(d.getString("data")))); }
      case "aesgcm": { Cipher c = Cipher.getInstance("AES/GCM/NoPadding"); c.init(d.optBoolean("open") ? Cipher.DECRYPT_MODE : Cipher.ENCRYPT_MODE, new SecretKeySpec(b(d.getString("key")), "AES"), new GCMParameterSpec(128, b(d.getString("iv")))); if (d.has("aad")) c.updateAAD(b(d.getString("aad"))); return b(c.doFinal(b(d.getString("data")))); }
      case "zip": return b(zip(d.getString("how"), d.optBoolean("open"), d.optInt("level", -1), b(d.getString("data"))));
      case "lock": return Lock.lock(d.getString("text"));
      case "unlock": return Lock.open(d.getString("data"));
      case "savePick": return saves.pick(d.getString("name"));
      case "savePicked": return saves.picked(d.getInt("id"));
      case "saveWrite": saves.write(d.getInt("id"), b(d.getString("data"))); return null;
      case "saveEnd": saves.end(d.getInt("id"), d.optBoolean("failed")); return null;
      // A file of the app for another one: "open" shows it there, "share" offers every app that takes it. false: nobody does.
      case "hand": {
        android.net.Uri u = Files.of(app, new File(p)); String type = Files.typeOf(p); boolean share = d.optString("how").equals("share"); android.content.Intent i = share ? new android.content.Intent(android.content.Intent.ACTION_SEND).setType(type).putExtra(android.content.Intent.EXTRA_STREAM, u) : new android.content.Intent(android.content.Intent.ACTION_VIEW).setDataAndType(u, type);
        i.addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION); i.setClipData(android.content.ClipData.newRawUri("", u)); return main.go(share ? main.offer(i) : i);
      }
      case "shareText": return main.go(main.offer(new android.content.Intent(android.content.Intent.ACTION_SEND).setType("text/plain").putExtra(android.content.Intent.EXTRA_TEXT, d.getString("text"))));
      case "internet": return main.go(new android.content.Intent(Build.VERSION.SDK_INT >= 29 ? android.provider.Settings.Panel.ACTION_INTERNET_CONNECTIVITY : android.provider.Settings.ACTION_WIRELESS_SETTINGS));
      case "print": main.print(d.getString("title"), d.getString("html")); return null;
      case "work": work = d.optBoolean("on") ? new String[] {d.optString("title"), d.optString("text"), d.optString("chat")} : null; if (work == null) main.workDone(); return null;
      case "notify": if (main.away()) Work.done(app, d.optString("name"), d.optString("title"), d.optString("text"), d.optString("chat")); return null;
      case "voices": return speaker.voices();
      case "speak": return speaker.say(d.getString("text"), d.optString("voice"), d.optDouble("rate", 1), p);
      case "said": return speaker.said(d.getString("id"));
      case "give": net.given(d.getString("id"), d.has("data") ? b(d.getString("data")) : null, d.optBoolean("end"), d.has("error")); return null;
      case "netOpen": return net.open(d);
      case "netRead": return net.read(d.getInt("id"));
      case "netStop": net.stop(d.getInt("id")); return null;
      case "up": main.up(d); return null;
      case "language": main.language(d.getString("lang")); return null;
      default: throw new Named("ENOSYS", what);
    }
  }

  private static String sha(String a) { return a.startsWith("sha") ? "SHA-" + a.substring(3) : a.toUpperCase(java.util.Locale.ROOT); }
  private static String kind(StructStat s) { return OsConstants.S_ISDIR(s.st_mode) ? "dir" : OsConstants.S_ISLNK(s.st_mode) ? "link" : "file"; }
  private static JSONObject stats(StructStat s) throws JSONException { double ms = Build.VERSION.SDK_INT >= 27 ? s.st_mtim.tv_sec * 1000.0 + s.st_mtim.tv_nsec / 1e6 : s.st_mtime * 1000.0; return new JSONObject().put("kind", kind(s)).put("size", s.st_size).put("mtimeMs", ms).put("mode", s.st_mode).put("ino", s.st_ino); }
  private static void noFolder(String p) throws ErrnoException, Named { if (OsConstants.S_ISDIR(Os.stat(p).st_mode)) throw new Named("EISDIR", p); }
  private static void remove(String p) throws ErrnoException { if (OsConstants.S_ISDIR(Os.lstat(p).st_mode)) { String[] list = new File(p).list(); if (list != null) for (String n : list) remove(p + "/" + n); } Os.remove(p); }
  private static byte[] part(InputStream in, long from, int len) throws IOException {
    for (long left = from; left > 0;) { long n = in.skip(left); if (n <= 0) { if (in.read() < 0) return new byte[0]; n = 1; } left -= n; }
    ByteArrayOutputStream out = new ByteArrayOutputStream(len > 0 ? len : 65536); byte[] x = new byte[65536]; int left = len < 0 ? Integer.MAX_VALUE : len;
    while (left > 0) { int n = in.read(x, 0, Math.min(x.length, left)); if (n < 0) break; out.write(x, 0, n); left -= n; } return out.toByteArray();
  }
  private static byte[] zip(String how, boolean open, int level, byte[] d) throws IOException, DataFormatException {
    ByteArrayOutputStream out = new ByteArrayOutputStream(Math.max(64, d.length)); byte[] x = new byte[65536];
    if (how.equals("gzip")) { if (open) { try (GZIPInputStream in = new GZIPInputStream(new java.io.ByteArrayInputStream(d))) { for (int n; (n = in.read(x)) > 0;) out.write(x, 0, n); } } else { try (GZIPOutputStream g = new GZIPOutputStream(out)) { g.write(d); } } return out.toByteArray(); }
    boolean raw = how.equals("raw");
    if (open) { Inflater i = new Inflater(raw); try { i.setInput(d); while (!i.finished()) { int n = i.inflate(x); if (n == 0 && (i.needsInput() || i.needsDictionary())) throw new EOFException("unexpected end of file"); out.write(x, 0, n); } } finally { i.end(); } }
    else { Deflater z = new Deflater(level, raw); try { z.setInput(d); z.finish(); while (!z.finished()) out.write(x, 0, z.deflate(x)); } finally { z.end(); } }
    return out.toByteArray();
  }
}

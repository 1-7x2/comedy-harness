// Saving a file: Android's own window asks where (Downloads, Drive, a USB stick…), and what the page has is written there.
// No permission is needed for that. The other side is save() in android/web/engine.js.
package comedy.harness.chat;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;
import android.webkit.MimeTypeMap;
import java.io.IOException;
import java.io.OutputStream;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.json.JSONException;
import org.json.JSONObject;

class Saves {
  static final int FIRST = 1000; // the numbers of these windows (MainActivity.onActivityResult)
  private static class One { Uri to; OutputStream out; boolean answered; }
  private final Map<Integer, One> all = new ConcurrentHashMap<>(); private final MainActivity app; private int last = FIRST;
  Saves(MainActivity app) { this.app = app; }

  synchronized int pick(String name) {
    int id = ++last; One one = new One(); all.put(id, one); String end = name.substring(name.lastIndexOf('.') + 1).toLowerCase(java.util.Locale.ROOT); String type = MimeTypeMap.getSingleton().getMimeTypeFromExtension(end);
    Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(type == null ? "application/octet-stream" : type).putExtra(Intent.EXTRA_TITLE, name);
    app.runOnUiThread(() -> { try { app.startActivityForResult(i, id); } catch (ActivityNotFoundException e) { one.answered = true; } });
    return id;
  }
  void answer(int id, Uri to) { One one = all.get(id); if (one != null) { one.to = to; one.answered = true; } }
  // null while the window is open, {} when it was closed, { name } once there is a place
  Object picked(int id) throws JSONException {
    One one = all.get(id); if (one == null) return new JSONObject(); if (!one.answered) return null; if (one.to == null) { all.remove(id); return new JSONObject(); }
    String name = "file"; try (Cursor c = app.getContentResolver().query(one.to, new String[] {OpenableColumns.DISPLAY_NAME}, null, null, null)) { if (c != null && c.moveToFirst() && c.getString(0) != null) name = c.getString(0); } catch (RuntimeException e) { /* a place that doesn't say */ }
    return new JSONObject().put("name", name);
  }
  void write(int id, byte[] data) throws IOException { One one = all.get(id); if (one == null) throw new IOException("closed"); if (one.out == null) { one.out = app.getContentResolver().openOutputStream(one.to, "wt"); if (one.out == null) throw new IOException("can’t be written"); } one.out.write(data); }
  void end(int id, boolean failed) throws IOException {
    One one = all.remove(id); if (one == null) return; if (one.out != null) one.out.close();
    if (failed) try { DocumentsContract.deleteDocument(app.getContentResolver(), one.to); } catch (Exception e) { /* half a file stays: that place doesn't let it be deleted */ }
  }
}

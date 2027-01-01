// Hands a file of the app over to another app: one the AI made, to open or share it (hand() in android/web/engine.js), and the
// place where the camera puts its photo. Only what is in these two folders, and only for an app that was given the address.
package comedy.harness.chat;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import android.webkit.MimeTypeMap;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;

public class Files extends ContentProvider {
  private static final String AT = "comedy.harness.chat.files";
  // files/files: what the AI made (COMEDY_OUTPUT_DIR). cache/share: copies made for this, photos, and what another app shared.
  private static File root(Context c, int n) { return n == 0 ? new File(c.getFilesDir(), "files") : shared(c); }
  static File shared(Context c) { File f = new File(c.getCacheDir(), "share"); f.mkdirs(); return f; }
  static void tidy(Context c) { File[] old = shared(c).listFiles(); if (old != null) for (File f : old) if (f.lastModified() < System.currentTimeMillis() - 86400000L) remove(f); }
  private static void remove(File f) { File[] in = f.listFiles(); if (in != null) for (File x : in) remove(x); f.delete(); }
  static String typeOf(String name) { if (name.endsWith(".apk")) return "application/vnd.android.package-archive"; String t = MimeTypeMap.getSingleton().getMimeTypeFromExtension(name.substring(name.lastIndexOf('.') + 1).toLowerCase(java.util.Locale.ROOT)); return t == null ? "application/octet-stream" : t; }

  static Uri of(Context c, File f) throws IOException {
    String p = f.getCanonicalPath();
    for (int i = 0; i < 2; i++) { String base = root(c, i).getCanonicalPath() + "/"; if (p.startsWith(base)) return new Uri.Builder().scheme("content").authority(AT).appendPath(String.valueOf(i)).appendEncodedPath(Uri.encode(p.substring(base.length()), "/")).build(); }
    throw new IOException("not a file to hand over");
  }
  private File file(Uri u) throws FileNotFoundException {
    try {
      java.util.List<String> parts = u.getPathSegments(); int n = Integer.parseInt(parts.get(0)); String base = root(getContext(), n).getCanonicalPath() + "/"; File f = new File(base + String.join("/", parts.subList(1, parts.size()))).getCanonicalFile();
      if (f.getPath().startsWith(base)) return f;
    } catch (IOException | RuntimeException e) { /* no such file */ }
    throw new FileNotFoundException(String.valueOf(u));
  }

  @Override public boolean onCreate() { return true; }
  @Override public String getType(Uri u) { return typeOf(String.valueOf(u.getLastPathSegment())); }
  @Override public ParcelFileDescriptor openFile(Uri u, String mode) throws FileNotFoundException {
    boolean write = mode.contains("w"); if (write && !"1".equals(u.getPathSegments().get(0))) throw new FileNotFoundException("only to read");
    return ParcelFileDescriptor.open(file(u), write ? ParcelFileDescriptor.MODE_READ_WRITE | ParcelFileDescriptor.MODE_CREATE | ParcelFileDescriptor.MODE_TRUNCATE : ParcelFileDescriptor.MODE_READ_ONLY);
  }
  @Override public Cursor query(Uri u, String[] want, String where, String[] args, String order) {
    String[] cols = want == null ? new String[] {OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE} : want; MatrixCursor c = new MatrixCursor(cols); Object[] row = new Object[cols.length];
    try { File f = file(u); for (int i = 0; i < cols.length; i++) row[i] = OpenableColumns.DISPLAY_NAME.equals(cols[i]) ? f.getName() : OpenableColumns.SIZE.equals(cols[i]) ? (Object) f.length() : null; c.addRow(row); } catch (FileNotFoundException e) { /* an empty answer */ }
    return c;
  }
  @Override public Uri insert(Uri u, ContentValues v) { return null; }
  @Override public int delete(Uri u, String where, String[] args) { return 0; }
  @Override public int update(Uri u, ContentValues v, String where, String[] args) { return 0; }
}

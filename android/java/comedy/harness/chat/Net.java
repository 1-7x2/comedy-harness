// Requests to other addresses for the server in the page (android/web/node/web.js). One is opened with its details, and the
// page reads its answer from /__net/<number>: first four bytes with the length of the head, then the head as JSON, then the
// body as it arrives. The web view gets that stream at once, so a slow answer holds up nothing else.
package comedy.harness.chat;

import android.util.Base64;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.ConnectException;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.NoRouteToHostException;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.net.UnknownHostException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLException;
import javax.net.ssl.SSLSocketFactory;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

class Net {
  private final Map<String, InputStream> open = new ConcurrentHashMap<>();
  private final AtomicInteger last = new AtomicInteger();

  int open(JSONObject q) { int id = last.incrementAndGet(); Answer a = new Answer(q); open.put(String.valueOf(id), a); a.start(); return id; }
  void stop(String id) { InputStream a = open.remove(id); if (a != null) try { a.close(); } catch (IOException e) { /* closed */ } }
  void stopAll() { for (String id : open.keySet()) stop(id); }
  InputStream answer(String id) { InputStream a = open.get(id); return a == null ? new ByteArrayInputStream(new byte[0]) : a; }

  // What a tag on the page asked for (<img src>), brought by the page itself, piece by piece (give in android/web/engine.js)
  String waitFor() { String id = "g" + last.incrementAndGet(); open.put(id, new Given()); return id; }
  void given(String id, byte[] data, boolean end, boolean failed) { InputStream a = open.get(id); if (!(a instanceof Given)) return; if (data != null) ((Given) a).parts.add(data); if (end) { ((Given) a).parts.add(failed ? BAD : END); open.remove(id); } }
  private static final byte[] END = new byte[0]; private static final byte[] BAD = new byte[0];
  private static class Given extends InputStream {
    final java.util.concurrent.LinkedBlockingQueue<byte[]> parts = new java.util.concurrent.LinkedBlockingQueue<>(); private byte[] now = {1}; private int at = 1;
    @Override public int read() throws IOException { byte[] one = new byte[1]; int n = read(one, 0, 1); return n < 0 ? -1 : one[0] & 255; }
    @Override public int read(byte[] b, int off, int len) throws IOException {
      while (at >= now.length) { if (now == END) return -1; if (now == BAD) throw new IOException("no answer"); try { byte[] next = parts.poll(60, java.util.concurrent.TimeUnit.SECONDS); now = next == null ? BAD : next; at = 0; } catch (InterruptedException e) { throw new IOException("stopped"); } }
      int n = Math.min(len, now.length - at); System.arraycopy(now, at, b, off, n); at += n; return n;
    }
    @Override public int available() { return 0; }
  }

  static String codeOf(Throwable e) {
    if (e instanceof UnknownHostException) return "ENOTFOUND";
    if (e instanceof SocketTimeoutException) return "ETIMEDOUT";
    if (e instanceof NoRouteToHostException) return "EHOSTUNREACH";
    if (e instanceof ConnectException) return String.valueOf(e.getMessage()).contains("ENETUNREACH") ? "ENETUNREACH" : "ECONNREFUSED";
    if (e instanceof SSLException) return "ERR_TLS_CERT_ALTNAME_INVALID";
    return "ECONNRESET";
  }

  private class Answer extends InputStream {
    private final JSONObject q; private HttpURLConnection c; private InputStream head; private InputStream body; private boolean ready; private volatile boolean closed;
    Answer(JSONObject q) { this.q = q; }
    void start() { new Thread(this::run, "net").start(); }
    private void run() {
      JSONObject said = new JSONObject(); InputStream in = null;
      try {
        try { in = ask(said); } catch (IOException | RuntimeException e) { said = new JSONObject().put("error", codeOf(e)).put("message", String.valueOf(e.getMessage())); }
      } catch (JSONException e) { /* only text is put in */ }
      byte[] h = said.toString().getBytes(StandardCharsets.UTF_8); byte[] all = ByteBuffer.allocate(4 + h.length).putInt(h.length).put(h).array();
      synchronized (this) { head = new ByteArrayInputStream(all); body = in; ready = true; notifyAll(); }
      if (closed) close();
    }
    private InputStream ask(JSONObject said) throws IOException, JSONException {
      URL url = new URL(q.getString("url")); String host = url.getHost(); String ip = q.optString("ip");
      // Another way to the same address, when the network's own name server lies about it (requestSecureDns in lib/websearch.js):
      // connected to the number, but the name is still the one the certificate has to be for.
      URL to = ip.isEmpty() ? url : new URL(url.getProtocol(), ip.contains(":") ? "[" + ip + "]" : ip, url.getPort(), url.getFile());
      c = (HttpURLConnection) to.openConnection(); c.setInstanceFollowRedirects(false); c.setUseCaches(false); c.setConnectTimeout(q.optInt("connectTimeout", 20000)); c.setReadTimeout(0);
      if (!ip.isEmpty() && c instanceof HttpsURLConnection) { HttpsURLConnection s = (HttpsURLConnection) c; s.setSSLSocketFactory(new Named(s.getSSLSocketFactory(), host)); s.setHostnameVerifier((h, session) -> HttpsURLConnection.getDefaultHostnameVerifier().verify(host, session)); }
      c.setRequestMethod(q.getString("method")); c.setRequestProperty("User-Agent", "Comedy Chat");
      JSONObject h = q.optJSONObject("headers"); if (h != null) for (Iterator<String> i = h.keys(); i.hasNext();) { String k = i.next(); if (!k.equalsIgnoreCase("content-length") && !k.equalsIgnoreCase("accept-encoding")) c.setRequestProperty(k, h.getString(k)); }
      if (!ip.isEmpty()) c.setRequestProperty("Host", host);
      if (q.has("body")) { byte[] b = Base64.decode(q.getString("body"), Base64.DEFAULT); c.setDoOutput(true); c.setFixedLengthStreamingMode(b.length); try (OutputStream o = c.getOutputStream()) { o.write(b); } }
      int status = c.getResponseCode(); if (status < 0) throw new IOException("That isn’t an http answer");
      JSONArray list = new JSONArray(); boolean packed = false;
      for (Map.Entry<String, List<String>> e : c.getHeaderFields().entrySet()) { if (e.getKey() == null || e.getKey().startsWith("X-Android-")) continue; for (String v : e.getValue()) list.put(new JSONArray().put(e.getKey()).put(v)); if (e.getKey().equalsIgnoreCase("content-encoding")) packed = true; }
      said.put("status", status).put("text", c.getResponseMessage() == null ? "" : c.getResponseMessage()).put("headers", list).put("unpacked", !packed); // (Android asks for gzip by itself, unpacks it and drops the header)
      InputStream in = status >= 400 ? c.getErrorStream() : c.getInputStream(); return in;
    }
    @Override public int read() throws IOException { byte[] one = new byte[1]; int n = read(one, 0, 1); return n < 0 ? -1 : one[0] & 255; }
    @Override public int read(byte[] b, int off, int len) throws IOException {
      synchronized (this) { while (!ready && !closed) { try { wait(); } catch (InterruptedException e) { throw new IOException("stopped"); } } }
      if (closed) throw new IOException("stopped"); int n = head.read(b, off, len); if (n > 0) return n; return body == null ? -1 : body.read(b, off, len);
    }
    @Override public int available() { return 0; }
    @Override public void close() { closed = true; synchronized (this) { notifyAll(); } open.values().remove(this); HttpURLConnection now = c; if (now != null) new Thread(now::disconnect, "net-end").start(); }
  }

  // A secure connection to a number that asks for (and is checked against) the real name.
  private static class Named extends SSLSocketFactory {
    private final SSLSocketFactory own; private final String name;
    Named(SSLSocketFactory own, String name) { this.own = own; this.name = name; }
    @Override public String[] getDefaultCipherSuites() { return own.getDefaultCipherSuites(); }
    @Override public String[] getSupportedCipherSuites() { return own.getSupportedCipherSuites(); }
    @Override public Socket createSocket(Socket s, String host, int port, boolean close) throws IOException { return own.createSocket(s, name, port, close); }
    @Override public Socket createSocket(String host, int port) throws IOException { return own.createSocket(new Socket(host, port), name, port, true); }
    @Override public Socket createSocket(String host, int port, InetAddress from, int fromPort) throws IOException { return own.createSocket(new Socket(host, port, from, fromPort), name, port, true); }
    @Override public Socket createSocket(InetAddress to, int port) throws IOException { return own.createSocket(new Socket(to, port), name, port, true); }
    @Override public Socket createSocket(InetAddress to, int port, InetAddress from, int fromPort) throws IOException { return own.createSocket(new Socket(to, port, from, fromPort), name, port, true); }
  }
}

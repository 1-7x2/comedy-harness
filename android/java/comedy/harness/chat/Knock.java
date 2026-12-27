// Looks for the PC (find in lib/pclink.js): at which of these addresses does anybody open? In a Wi-Fi most addresses are empty,
// and an empty one doesn't say so, it says nothing. So all of them are tried at the same time, by one thread, and the whole
// search takes as long as one address. Nothing is sent; whoever opens is asked for its name afterwards.
package comedy.harness.chat;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.channels.SelectionKey;
import java.nio.channels.Selector;
import java.nio.channels.SocketChannel;
import java.util.Iterator;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.json.JSONArray;
import org.json.JSONException;

class Knock {
  private static final int AT_ONCE = 400; // (each one is an open file for Android)
  private static final long A_BIT_MORE = 500; // ms: once somebody opened, others may still, but nobody waits for the silent ones
  private static class One { JSONArray opened; }
  private final Map<Integer, One> all = new ConcurrentHashMap<>(); private int last;

  // list: "192.168.1.5:7780"… -> a number for opened()
  synchronized int start(JSONArray list, int ms) {
    int id = ++last; One one = new One(); all.put(id, one);
    new Thread(() -> { JSONArray out = new JSONArray(); for (int from = 0; from < list.length(); from += AT_ONCE) try { round(list, from, ms, out); } catch (IOException | JSONException | RuntimeException e) { /* this part of the list opened to nobody */ } synchronized (one) { one.opened = out; } }, "knock").start();
    return id;
  }
  // null while it is still trying
  JSONArray opened(int id) { One one = all.get(id); if (one == null) return new JSONArray(); synchronized (one) { if (one.opened != null) all.remove(id); return one.opened; } }

  private static void round(JSONArray list, int from, int ms, JSONArray out) throws IOException, JSONException {
    try (Selector s = Selector.open()) {
      int open = 0;
      for (int i = from; i < Math.min(from + AT_ONCE, list.length()); i++) {
        String h = list.getString(i); int colon = h.lastIndexOf(':'); if (!h.matches("[0-9.]+:[0-9]+")) continue; // (numbers only: no name is looked up)
        SocketChannel c = null;
        try { c = SocketChannel.open(); c.configureBlocking(false); if (c.connect(new InetSocketAddress(InetAddress.getByName(h.substring(0, colon)), Integer.parseInt(h.substring(colon + 1))))) { out.put(h); c.close(); } else { c.register(s, SelectionKey.OP_CONNECT, h); open++; } }
        catch (IOException | RuntimeException e) { if (c != null) try { c.close(); } catch (IOException x) { /* closed */ } }
      }
      long end = System.nanoTime() + ms * 1000000L;
      while (open > 0) {
        long left = (end - System.nanoTime()) / 1000000L; if (left <= 0) break; s.select(left);
        for (Iterator<SelectionKey> k = s.selectedKeys().iterator(); k.hasNext();) {
          SelectionKey key = k.next(); k.remove(); SocketChannel c = (SocketChannel) key.channel(); open--;
          try { if (c.finishConnect()) { out.put(key.attachment()); end = Math.min(end, System.nanoTime() + A_BIT_MORE * 1000000L); } } catch (IOException e) { /* closed to us */ }
          key.cancel(); c.close();
        }
      }
      for (SelectionKey key : s.keys()) try { key.channel().close(); } catch (IOException e) { /* closed */ }
    }
  }
}

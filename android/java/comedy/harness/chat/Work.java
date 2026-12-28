// Keeps an answer going while you are in another app or the screen is off. Android stops an app nobody looks at after a moment, unless
// it says in a notification what it is doing: that is this one. It starts when you leave while an answer is being written
// (MainActivity.onPause), and is gone when you come back or the answer is there.
package comedy.harness.chat;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Color;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.util.Log;

public class Work extends Service {
  private static final int NOW = 1; private static final long LONGEST = 60 * 60 * 1000L;
  private PowerManager.WakeLock awake;

  // name: what this kind of notification is called in Android's settings (in the app's language: public/phoneways.js)
  static Notification note(Context c, String kind, String name, String title, String text, String chat, boolean stays) {
    NotificationManager m = c.getSystemService(NotificationManager.class); m.createNotificationChannel(new NotificationChannel(kind, name, stays ? NotificationManager.IMPORTANCE_LOW : NotificationManager.IMPORTANCE_DEFAULT));
    Intent open = new Intent(c, MainActivity.class).setAction("comedy.OPEN." + chat).putExtra("chat", chat).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
    return new Notification.Builder(c, kind).setSmallIcon(android.R.drawable.stat_notify_chat).setColor(Color.rgb(0xed, 0x25, 0x53)).setContentTitle(title).setContentText(text).setStyle(new Notification.BigTextStyle().bigText(text))
      .setContentIntent(PendingIntent.getActivity(c, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)).setOngoing(stays).setAutoCancel(!stays).build();
  }
  static void done(Context c, String name, String title, String text, String chat) { c.getSystemService(NotificationManager.class).notify(chat, 2, note(c, "done", name, title, text, chat, false)); }
  static void start(Context c, String title, String text, String chat) {
    try { c.startForegroundService(new Intent(c, Work.class).putExtra("title", title).putExtra("text", text).putExtra("chat", chat)); } catch (RuntimeException e) { Log.w(MainActivity.TAG, "It can’t go on in the background: " + e.getMessage()); }
  }
  static void stop(Context c) { c.stopService(new Intent(c, Work.class)); }

  @Override public int onStartCommand(Intent i, int flags, int id) {
    if (i == null) { stopSelf(); return START_NOT_STICKY; }
    String text = String.valueOf(i.getStringExtra("text")); Notification n = note(this, "work", text, String.valueOf(i.getStringExtra("title")), text, String.valueOf(i.getStringExtra("chat")), true);
    if (Build.VERSION.SDK_INT >= 29) startForeground(NOW, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC); else startForeground(NOW, n);
    if (awake == null) { awake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "comedy:answer"); awake.acquire(LONGEST); }
    return START_NOT_STICKY;
  }
  @Override public void onTimeout(int id, int type) { stopSelf(); } // (Android 15 gives such work six hours a day)
  @Override public void onDestroy() { if (awake != null && awake.isHeld()) awake.release(); super.onDestroy(); }
  @Override public IBinder onBind(Intent i) { return null; }
}

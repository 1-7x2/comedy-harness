// The phone's own voices (Android's text-to-speech), for a spoken line in a sound the AI makes (lib/media/sound/speech.js). The line is
// written into a file; nothing is played. Android answers later, so the page asks again until there is an answer.
package comedy.harness.chat;

import android.content.Context;
import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import java.io.File;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

class Speaker {
  private final Context app; private TextToSpeech voice; private volatile int state; private int last; private final Map<String, String> said = new ConcurrentHashMap<>();
  Speaker(Context app) { this.app = app; }
  // null: it is still starting
  synchronized JSONArray voices() throws JSONException {
    if (voice == null) voice = new TextToSpeech(app, (ok) -> { state = ok == TextToSpeech.SUCCESS ? 1 : 2; }); if (state == 0) return null; JSONArray out = new JSONArray(); if (state == 2) { voice = null; state = 0; return out; }
    voice.setOnUtteranceProgressListener(new UtteranceProgressListener() {
      @Override public void onStart(String id) { }
      @Override public void onDone(String id) { said.put(id, ""); }
      @Override public void onError(String id) { said.put(id, "error"); }
      @Override public void onError(String id, int code) { said.put(id, "error " + code); }
    });
    Voice own = voice.getDefaultVoice(); Set<Voice> all = voice.getVoices(); if (all == null) return out;
    for (Voice v : all) if (!v.isNetworkConnectionRequired() && !v.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)) out.put(new JSONObject().put("name", v.getName()).put("id", v.getName()).put("lang", v.getLocale().toLanguageTag()).put("gender", "").put("engine", "android").put("isDefault", own != null && own.getName().equals(v.getName())));
    return out;
  }
  synchronized String say(String text, String name, double rate, String file) {
    if (voice == null || state != 1) throw new IllegalStateException("The phone’s speech isn’t ready"); for (Voice v : voice.getVoices()) if (v.getName().equals(name)) voice.setVoice(v); voice.setSpeechRate((float) rate); String id = "line-" + (++last);
    if (voice.synthesizeToFile(text, new Bundle(), new File(file), id) != TextToSpeech.SUCCESS) throw new IllegalStateException("The phone’s speech didn’t take the line"); return id;
  }
  // null: it still speaks; "": it is done; else what went wrong
  String said(String id) { return said.remove(id); }
  synchronized void close() { if (voice != null) voice.shutdown(); voice = null; state = 0; }
}

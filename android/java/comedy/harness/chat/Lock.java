// API keys and the key for the PC, locked with Android's own key store (lib/secrets.js, "android:"). The key is made on this
// phone, stays in its key store, and can't be read out: a copy of the app's files is no use on another device.
package comedy.harness.chat;

import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.Key;
import java.security.KeyStore;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.spec.GCMParameterSpec;

class Lock {
  private static final String NAME = "comedy-keys"; private static final String HOW = "AES/GCM/NoPadding";
  private static synchronized Key key() throws GeneralSecurityException, IOException {
    KeyStore store = KeyStore.getInstance("AndroidKeyStore"); store.load(null); Key k = store.getKey(NAME, null); if (k != null) return k;
    KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
    g.init(new KeyGenParameterSpec.Builder(NAME, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build());
    return g.generateKey();
  }
  static String lock(String text) throws GeneralSecurityException, IOException {
    Cipher c = Cipher.getInstance(HOW); c.init(Cipher.ENCRYPT_MODE, key()); byte[] iv = c.getIV(); byte[] x = c.doFinal(text.getBytes(StandardCharsets.UTF_8));
    byte[] all = Arrays.copyOf(iv, iv.length + x.length); System.arraycopy(x, 0, all, iv.length, x.length); return Base64.encodeToString(all, Base64.NO_WRAP);
  }
  static String open(String data) throws GeneralSecurityException, IOException {
    byte[] all = Base64.decode(data, Base64.DEFAULT); Cipher c = Cipher.getInstance(HOW); c.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, all, 0, 12)); return new String(c.doFinal(all, 12, all.length - 12), StandardCharsets.UTF_8);
  }
}

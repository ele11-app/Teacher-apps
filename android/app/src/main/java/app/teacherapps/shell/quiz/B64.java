package app.teacherapps.shell.quiz;

import java.io.ByteArrayOutputStream;

/** Base64 without java.util.Base64, which older Android phones (7.x) do not have. */
final class B64 {
    private B64() {
    }

    private static final char[] ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/".toCharArray();
    private static final int[] VAL = new int[128];

    static {
        java.util.Arrays.fill(VAL, -1);
        for (int i = 0; i < ABC.length; i++) VAL[ABC[i]] = i;
        VAL['-'] = 62;
        VAL['_'] = 63;
    }

    static String encode(byte[] d) {
        StringBuilder b = new StringBuilder((d.length + 2) / 3 * 4);
        for (int i = 0; i < d.length; i += 3) {
            int n = (d[i] & 0xff) << 16 | (i + 1 < d.length ? (d[i + 1] & 0xff) << 8 : 0) | (i + 2 < d.length ? d[i + 2] & 0xff : 0);
            b.append(ABC[n >> 18 & 63]).append(ABC[n >> 12 & 63]);
            b.append(i + 1 < d.length ? ABC[n >> 6 & 63] : '=');
            b.append(i + 2 < d.length ? ABC[n & 63] : '=');
        }
        return b.toString();
    }

    /** Skips line breaks and other characters that are not Base64. */
    static byte[] decode(String s) {
        ByteArrayOutputStream out = new ByteArrayOutputStream(s.length() * 3 / 4);
        int acc = 0, bits = 0;
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c == '=') break;
            if (c >= 128 || VAL[c] < 0) continue;
            acc = acc << 6 | VAL[c];
            bits += 6;
            if (bits >= 8) {
                bits -= 8;
                out.write(acc >> bits & 0xff);
            }
        }
        return out.toByteArray();
    }
}

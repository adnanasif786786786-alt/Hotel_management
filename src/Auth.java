import java.security.MessageDigest;
import java.security.SecureRandom;
import java.security.spec.KeySpec;
import java.util.Base64;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;

//Password hashing (PBKDF2-SHA256, JDK only) and in-memory login sessions.//
//Sessions live in memory, so restarting the server signs everyone out.//

public final class Auth {

    public static final String COOKIE_NAME = "HR_SESSION";

    private static final int ITERATIONS = 65536;
    private static final int KEY_BITS = 256;
    private static final long SESSION_MS = 8L * 60 * 60 * 1000;   // 8 hours
    private static final int SESSION_MAX_AGE_SECONDS = 8 * 60 * 60;

    private static final SecureRandom RANDOM = new SecureRandom();
    private static final Map<String, Session> SESSIONS = new ConcurrentHashMap<>();

    public record Session(String username, String fullName, String role, long expiresAt) {
    }

    private Auth() {
    }

    // ---------- Passwords ----------

    public static String hashPassword(String password) {
        byte[] salt = new byte[16];
        RANDOM.nextBytes(salt);
        byte[] hash = pbkdf2(password.toCharArray(), salt, ITERATIONS);
        return ITERATIONS + "$"
                + Base64.getEncoder().encodeToString(salt) + "$"
                + Base64.getEncoder().encodeToString(hash);
    }

    public static boolean verifyPassword(String password, String stored) {
        String[] parts = stored.split("\\$");
        if (parts.length != 3) {
            return false;
        }
        int iterations = Integer.parseInt(parts[0]);
        byte[] salt = Base64.getDecoder().decode(parts[1]);
        byte[] expected = Base64.getDecoder().decode(parts[2]);
        byte[] actual = pbkdf2(password.toCharArray(), salt, iterations);
        return MessageDigest.isEqual(expected, actual);   // constant-time comparison
    }

    private static byte[] pbkdf2(char[] password, byte[] salt, int iterations) {
        try {
            KeySpec spec = new PBEKeySpec(password, salt, iterations, KEY_BITS);
            return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();
        } catch (Exception e) {
            throw new IllegalStateException("Password hashing failed", e);
        }
    }

    // ---------- Sessions ----------

    public static String createSession(String username, String fullName, String role) {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        SESSIONS.put(token, new Session(username, fullName, role, System.currentTimeMillis() + SESSION_MS));
        return token;
    }

    public static Session find(String token) {
        if (token == null) {
            return null;
        }
        Session s = SESSIONS.get(token);
        if (s == null) {
            return null;
        }
        if (s.expiresAt() < System.currentTimeMillis()) {
            SESSIONS.remove(token);
            return null;
        }
        return s;
    }

    // Keep the signed-in session's display name in sync after a profile change.
    public static void renameSession(String token, String fullName) {
        if (token != null) {
            SESSIONS.computeIfPresent(token,
                    (k, s) -> new Session(s.username(), fullName, s.role(), s.expiresAt()));
        }
    }

    public static void destroy(String token) {
        if (token != null) {
            SESSIONS.remove(token);
        }
    }

    // ---------- Cookies ----------

    public static String tokenFromCookieHeader(String header) {
        if (header == null) {
            return null;
        }
        for (String part : header.split(";")) {
            String[] kv = part.trim().split("=", 2);
            if (kv.length == 2 && kv[0].equals(COOKIE_NAME)) {
                return kv[1];
            }
        }
        return null;
    }

    public static String sessionCookie(String token) {
        return COOKIE_NAME + "=" + token + "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" + SESSION_MAX_AGE_SECONDS;
    }

    public static String clearCookie() {
        return COOKIE_NAME + "=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0";
    }
}

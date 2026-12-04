import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.concurrent.Executors;

//HTTP server: serves the web UI from ./web and a JSON API under /api.//
//Uses only the JDK (com.sun.net.httpserver), so no framework is needed.//

public class WebServer {

    private final HttpServer server;
    private final ReservationFacade facade;
    private final UserRepository users;
    private final ProfileRepository profiles;
    private final SettingsRepository settings;
    private final Path webRoot = Paths.get("web").toAbsolutePath().normalize();

    private static final java.util.regex.Pattern EMAIL =
            java.util.regex.Pattern.compile("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$");
    private static final java.util.regex.Pattern PHONE =
            java.util.regex.Pattern.compile("^[0-9+()\\-\\s]{7,30}$");
    private static final java.util.regex.Pattern AVATAR =
            java.util.regex.Pattern.compile("^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$");
    private static final int AVATAR_MAX_CHARS = 400_000;   // about 300 KB of image data

    public WebServer(int port, ReservationFacade facade, UserRepository users,
                     ProfileRepository profiles, SettingsRepository settings) throws IOException {
        this.facade = facade;
        this.users = users;
        this.profiles = profiles;
        this.settings = settings;
        // HOST=localhost locally (default); the container sets HOST=0.0.0.0 so the port is reachable.
        String host = System.getenv().getOrDefault("HOST", "localhost");
        this.server = HttpServer.create(new InetSocketAddress(host, port), 0);
        this.server.setExecutor(Executors.newFixedThreadPool(8));
        this.server.createContext("/api/", this::handleApi);
        this.server.createContext("/", this::handleStatic);
    }

    public void start() {
        server.start();
    }

    // ---------- API ----------

    private void handleApi(HttpExchange ex) throws IOException {
        try {
            String method = ex.getRequestMethod().toUpperCase();
            Map<String, List<String>> params;

            if ("POST".equals(method)) {
                String body = new String(ex.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
                params = parseForm(body);
            } else {
                params = parseForm(ex.getRequestURI().getRawQuery());
            }

            String path = ex.getRequestURI().getPath().substring("/api".length());

            // Login, logout and "who am I" are open. Everything else needs a valid session.
            if (path.startsWith("/auth/")) {
                handleAuth(ex, method, path, params);
                return;
            }

            String token = Auth.tokenFromCookieHeader(ex.getRequestHeaders().getFirst("Cookie"));
            Auth.Session session = Auth.find(token);
            if (session == null) {
                sendJson(ex, 401, error("Please sign in to continue."));
                return;
            }

            if (path.startsWith("/profile")) {
                handleProfile(ex, method, path, params, token, session);
                return;
            }

            if (path.startsWith("/users")) {
                handleUsers(ex, method, path, params, session);
                return;
            }

            if (path.startsWith("/settings")) {
                handleSettings(ex, method, path, params, session);
                return;
            }

            Object result = route(method, path, params, session);
            sendJson(ex, 200, result);

        } catch (NumberFormatException | DateTimeParseException e) {
            sendJson(ex, 400, error("Please check the dates and numbers you entered."));
        } catch (IllegalArgumentException | IllegalStateException e) {
            sendJson(ex, 400, error(e.getMessage()));
        } catch (NoSuchElementException e) {
            sendJson(ex, 404, error(e.getMessage()));
        } catch (SQLException e) {
            e.printStackTrace();
            sendJson(ex, 500, error("Database error: " + e.getMessage()));
        } catch (RuntimeException e) {
            e.printStackTrace();
            sendJson(ex, 500, error("Unexpected server error."));
        }
    }

    // ---------- Profile (the signed-in admin/staff member) ----------

    private void handleProfile(HttpExchange ex, String method, String path, Map<String, List<String>> p,
                               String token, Auth.Session session) throws IOException, SQLException {

        UserRepository.User user = users.findByUsername(session.username());
        if (user == null) {
            sendJson(ex, 404, error("Account not found."));
            return;
        }

        if ("GET".equals(method) && "/profile".equals(path)) {
            sendJson(ex, 200, profileJson(user, profiles.find(user.id())));
            return;
        }

        if ("POST".equals(method) && "/profile".equals(path)) {
            String fullName = value(p, "fullName").trim();
            String email = value(p, "email").trim();
            String phone = value(p, "phone").trim();
            String jobTitle = value(p, "jobTitle").trim();

            if (fullName.length() < 2 || fullName.length() > 120) {
                throw new IllegalArgumentException("Full name must be between 2 and 120 characters.");
            }
            if (email.length() > 120 || (!email.isEmpty() && !EMAIL.matcher(email).matches())) {
                throw new IllegalArgumentException("Please enter a valid email address.");
            }
            if (!phone.isEmpty() && !PHONE.matcher(phone).matches()) {
                throw new IllegalArgumentException("Please enter a valid phone number.");
            }
            if (jobTitle.length() > 80) {
                throw new IllegalArgumentException("Job title must be 80 characters or fewer.");
            }

            users.updateFullName(user.id(), fullName);
            profiles.saveDetails(user.id(), email, phone, jobTitle);
            Auth.renameSession(token, fullName);

            UserRepository.User updated =
                    new UserRepository.User(user.id(), user.username(), user.passwordHash(), fullName, user.role());
            sendJson(ex, 200, profileJson(updated, profiles.find(user.id())));
            return;
        }

        if ("POST".equals(method) && "/profile/avatar".equals(path)) {
            String avatar = value(p, "avatar");
            if (avatar.length() > AVATAR_MAX_CHARS || !AVATAR.matcher(avatar).matches()) {
                throw new IllegalArgumentException("Please upload a PNG, JPG or WebP image under 300 KB.");
            }
            profiles.saveAvatar(user.id(), avatar);
            sendJson(ex, 200, profileJson(user, profiles.find(user.id())));
            return;
        }

        // The administrator's public card, shown on every dashboard.
        if ("GET".equals(method) && "/profile/admin".equals(path)) {
            UserRepository.User admin = users.findFirstByRole("ADMIN");
            if (admin == null) {
                sendJson(ex, 404, error("No administrator found."));
                return;
            }
            sendJson(ex, 200, profileJson(admin, profiles.find(admin.id())));
            return;
        }

        if ("POST".equals(method) && "/profile/avatar/remove".equals(path)) {
            profiles.saveAvatar(user.id(), null);
            sendJson(ex, 200, profileJson(user, profiles.find(user.id())));
            return;
        }

        // Appearance: this user's theme, font, text size and accent, kept on the account.
        if ("GET".equals(method) && "/profile/prefs".equals(path)) {
            ProfileRepository.Prefs saved = profiles.findPrefs(user.id());
            sendJson(ex, 200, saved == null ? map("saved", false) : prefsJson(saved));
            return;
        }

        if ("POST".equals(method) && "/profile/prefs".equals(path)) {
            ProfileRepository.Prefs next = new ProfileRepository.Prefs(
                    pickPref(p, "theme", PREF_THEMES, "dark"),
                    pickPref(p, "font", PREF_FONTS, "inter"),
                    pickPref(p, "size", PREF_SIZES, "medium"),
                    pickPref(p, "accent", PREF_ACCENTS, "indigo"));

            profiles.savePrefs(user.id(), next);
            // The sign-in page does not know who is signing in, so it uses the look saved last.
            settings.set("look_theme", next.theme());
            settings.set("look_font", next.font());
            settings.set("look_size", next.size());
            settings.set("look_accent", next.accent());

            sendJson(ex, 200, prefsJson(next));
            return;
        }

        throw new NoSuchElementException("Endpoint not found: " + method + " " + path);
    }

    // ---------- Appearance helpers ----------

    private static final java.util.Set<String> PREF_THEMES = java.util.Set.of("dark", "light", "system");
    private static final java.util.Set<String> PREF_FONTS = java.util.Set.of("inter", "system", "serif");
    private static final java.util.Set<String> PREF_SIZES = java.util.Set.of("small", "medium", "large");
    private static final java.util.Set<String> PREF_ACCENTS = java.util.Set.of("indigo", "emerald", "rose", "amber", "sky");

    // Returns the submitted value if it is allowed, otherwise the default.
    private static String pickPref(Map<String, List<String>> p, String key,
                                   java.util.Set<String> allowed, String fallback) {
        String v = value(p, key);
        return allowed.contains(v) ? v : fallback;
    }

    private static Map<String, Object> prefsJson(ProfileRepository.Prefs prefs) {
        return map("saved", true, "theme", prefs.theme(), "font", prefs.font(),
                "size", prefs.size(), "accent", prefs.accent());
    }

    // The look the sign-in page should use: the last one saved by a signed-in user.
    private Map<String, Object> lookJson() throws SQLException {
        return map(
                "theme", settings.get("look_theme", "dark"),
                "font", settings.get("look_font", "inter"),
                "size", settings.get("look_size", "medium"),
                "accent", settings.get("look_accent", "indigo"));
    }

    // ---------- Sign-in page text (administrator edits; everyone reads) ----------

    // Every editable piece of the sign-in page, with its default text.
    private static final Map<String, String> LOGIN_DEFAULTS = new LinkedHashMap<>();
    static {
        LOGIN_DEFAULTS.put("headline", "Every stay,");
        LOGIN_DEFAULTS.put("headline_em", "impeccably");
        LOGIN_DEFAULTS.put("headline_end", "managed.");
        LOGIN_DEFAULTS.put("chip", "Room 201 · Deluxe · Available");
        LOGIN_DEFAULTS.put("stat1_value", "Real-time");
        LOGIN_DEFAULTS.put("stat1_label", "availability");
        LOGIN_DEFAULTS.put("stat2_value", "Secure");
        LOGIN_DEFAULTS.put("stat2_label", "staff access");
        LOGIN_DEFAULTS.put("stat3_value", "One");
        LOGIN_DEFAULTS.put("stat3_label", "workspace");
    }

    private Map<String, Object> loginContentJson() throws SQLException {
        Map<String, Object> out = new LinkedHashMap<>();
        for (Map.Entry<String, String> e : LOGIN_DEFAULTS.entrySet()) {
            out.put(e.getKey(), settings.get("login_" + e.getKey(), e.getValue()));
        }
        return out;
    }

    // ---------- Hotel brand (administrator edits; everyone reads) ----------

    private Map<String, Object> brandJson() throws SQLException {
        return map(
                "name", settings.get("hotel_name", "HotelRes"),
                "tagline", settings.get("hotel_tagline", "Reservation System"));
    }

    private void handleSettings(HttpExchange ex, String method, String path,
                                Map<String, List<String>> p, Auth.Session session) throws IOException, SQLException {

        if ("GET".equals(method) && "/settings/brand".equals(path)) {
            sendJson(ex, 200, brandJson());
            return;
        }

        if ("GET".equals(method) && "/settings/content".equals(path)) {
            sendJson(ex, 200, loginContentJson());
            return;
        }

        if ("POST".equals(method) && "/settings/content".equals(path)) {
            if (!"ADMIN".equals(session.role())) {
                sendJson(ex, 403, error("Only the administrator can change the sign-in page."));
                return;
            }

            Map<String, String> values = new LinkedHashMap<>();
            for (String key : LOGIN_DEFAULTS.keySet()) {
                String v = value(p, key).trim();
                if (v.isEmpty()) {
                    throw new IllegalArgumentException("Please fill in every sign-in page field.");
                }
                if (v.length() > 160) {
                    throw new IllegalArgumentException("Keep each sign-in page text under 160 characters.");
                }
                values.put(key, v);
            }
            for (Map.Entry<String, String> e : values.entrySet()) {
                settings.set("login_" + e.getKey(), e.getValue());
            }
            sendJson(ex, 200, loginContentJson());
            return;
        }

        if ("POST".equals(method) && "/settings/brand".equals(path)) {
            if (!"ADMIN".equals(session.role())) {
                sendJson(ex, 403, error("Only the administrator can change hotel details."));
                return;
            }

            String name = value(p, "name").trim();
            String tagline = value(p, "tagline").trim();

            if (name.length() < 2 || name.length() > 40) {
                throw new IllegalArgumentException("Hotel name must be between 2 and 40 characters.");
            }
            if (tagline.length() > 60) {
                throw new IllegalArgumentException("Tagline must be 60 characters or fewer.");
            }

            settings.set("hotel_name", name);
            settings.set("hotel_tagline", tagline);
            sendJson(ex, 200, brandJson());
            return;
        }

        throw new NoSuchElementException("Endpoint not found: " + method + " " + path);
    }

    // ---------- Staff accounts (administrator only) ----------

    private static final java.util.regex.Pattern USERNAME =
            java.util.regex.Pattern.compile("^[a-z0-9._-]{3,50}$");

    private void handleUsers(HttpExchange ex, String method, String path,
                             Map<String, List<String>> p, Auth.Session session) throws IOException, SQLException {

        if (!"ADMIN".equals(session.role())) {
            sendJson(ex, 403, error("Only the administrator can manage staff accounts."));
            return;
        }

        if ("GET".equals(method) && "/users".equals(path)) {
            List<Object> out = new ArrayList<>();
            for (UserRepository.User u : users.findAll()) {
                out.add(map("username", u.username(), "fullName", u.fullName(), "role", u.role()));
            }
            sendJson(ex, 200, out);
            return;
        }

        if ("POST".equals(method) && "/users".equals(path)) {
            String username = value(p, "username").trim().toLowerCase();
            String fullName = value(p, "fullName").trim();
            String password = value(p, "password");

            if (!USERNAME.matcher(username).matches()) {
                throw new IllegalArgumentException("Username: 3–50 characters, letters, numbers, dot, dash or underscore.");
            }
            if (fullName.length() < 2 || fullName.length() > 120) {
                throw new IllegalArgumentException("Full name must be between 2 and 120 characters.");
            }
            if (password.length() < 8) {
                throw new IllegalArgumentException("Temporary password must be at least 8 characters.");
            }
            if (users.findByUsername(username) != null) {
                throw new IllegalArgumentException("That username is already taken.");
            }

            users.insert(username, Auth.hashPassword(password), fullName, "STAFF");
            sendJson(ex, 200, map("username", username, "fullName", fullName, "role", "STAFF"));
            return;
        }

        throw new NoSuchElementException("Endpoint not found: " + method + " " + path);
    }

    private static Map<String, Object> profileJson(UserRepository.User u, ProfileRepository.Profile pr) {
        return map(
                "username", u.username(),
                "fullName", u.fullName(),
                "role", u.role(),
                "email", pr.email(),
                "phone", pr.phone(),
                "jobTitle", pr.jobTitle(),
                "avatar", pr.avatar());
    }

    // ---------- Auth ----------

    private void handleAuth(HttpExchange ex, String method, String path,
                            Map<String, List<String>> p) throws IOException, SQLException {

        String token = Auth.tokenFromCookieHeader(ex.getRequestHeaders().getFirst("Cookie"));

        switch (method + " " + path) {
            case "POST /auth/login": {
                String username = value(p, "username").trim();
                String password = value(p, "password");

                UserRepository.User user = username.isEmpty() ? null : users.findByUsername(username);
                if (user == null || password.isEmpty() || !Auth.verifyPassword(password, user.passwordHash())) {
                    sendJson(ex, 401, error("Invalid username or password."));
                    return;
                }

                String newToken = Auth.createSession(user.username(), user.fullName(), user.role());
                ex.getResponseHeaders().add("Set-Cookie", Auth.sessionCookie(newToken));
                sendJson(ex, 200, map("username", user.username(), "fullName", user.fullName(), "role", user.role()));
                return;
            }
            case "GET /auth/look": {
                sendJson(ex, 200, lookJson());
                return;
            }
            case "GET /auth/me": {
                Auth.Session s = Auth.find(token);
                if (s == null) {
                    sendJson(ex, 401, error("Please sign in to continue."));
                    return;
                }
                sendJson(ex, 200, map("username", s.username(), "fullName", s.fullName(), "role", s.role()));
                return;
            }
            case "POST /auth/change-password": {
                Auth.Session s = Auth.find(token);
                if (s == null) {
                    sendJson(ex, 401, error("Please sign in to continue."));
                    return;
                }

                String current = value(p, "currentPassword");
                String next = value(p, "newPassword");

                UserRepository.User user = users.findByUsername(s.username());
                if (user == null || current.isEmpty() || !Auth.verifyPassword(current, user.passwordHash())) {
                    sendJson(ex, 400, error("Your current password is incorrect."));
                    return;
                }
                if (next.length() < 8) {
                    sendJson(ex, 400, error("New password must be at least 8 characters."));
                    return;
                }
                if (next.equals(current)) {
                    sendJson(ex, 400, error("New password must be different from the current one."));
                    return;
                }

                users.updatePasswordHash(user.username(), Auth.hashPassword(next));
                sendJson(ex, 200, map("ok", true));
                return;
            }
            case "GET /auth/content": {
                // Public: the sign-in page text, read before anyone is signed in.
                sendJson(ex, 200, loginContentJson());
                return;
            }
            case "GET /auth/brand": {
                // Public: the sign-in page and the app both need the hotel name before login.
                sendJson(ex, 200, brandJson());
                return;
            }
            case "GET /auth/preview": {
                // Shown on the sign-in page after the username is typed: name and photo only.
                String username = value(p, "username").trim();
                UserRepository.User user = username.isEmpty() ? null : users.findByUsername(username);
                if (user == null) {
                    sendJson(ex, 200, map("fullName", null, "avatar", null));
                    return;
                }
                ProfileRepository.Profile pr = profiles.find(user.id());
                sendJson(ex, 200, map("fullName", user.fullName(), "avatar", pr.avatar()));
                return;
            }
            case "POST /auth/logout": {
                Auth.destroy(token);
                ex.getResponseHeaders().add("Set-Cookie", Auth.clearCookie());
                sendJson(ex, 200, map("ok", true));
                return;
            }
            default:
                sendJson(ex, 404, error("Endpoint not found."));
        }
    }

    private Object route(String method, String path, Map<String, List<String>> p,
                         Auth.Session session) throws SQLException {
        String[] seg = path.split("/");        // "/bookings/3/checkin" -> ["", "bookings", "3", "checkin"]
        String first = seg.length > 1 ? seg[1] : "";

        if ("GET".equals(method)) {
            switch (path) {
                case "/rooms":
                    return roomList(facade.allRooms());
                case "/rooms/available": {
                    // "exclude" is sent by the edit screen, so a booking does not block its own room.
                    String exclude = value(p, "exclude");
                    return exclude.isEmpty()
                            ? roomList(facade.availableRooms(date(p, "checkIn"), date(p, "checkOut")))
                            : roomList(facade.availableRooms(date(p, "checkIn"), date(p, "checkOut"),
                                    parseId(exclude)));
                }
                case "/quote":
                    return bookingJson(facade.quote(integer(p, "roomNumber"),
                            date(p, "checkIn"), date(p, "checkOut"), addOns(p)));
                case "/addons":
                    return addOnList();
                case "/bookings":
                    return bookingList(facade.allBookings());
                case "/stats":
                    return facade.dashboard();
                default:
                    if (seg.length == 3 && "bookings".equals(first)) {
                        return bookingJson(facade.findBooking(parseId(seg[2])));
                    }
            }
        } else if ("POST".equals(method)) {
            if ("/bookings".equals(path)) {
                return bookingJson(createBooking(p));
            }
            if (seg.length == 4 && "bookings".equals(first)) {
                int id = parseId(seg[2]);
                switch (seg[3]) {
                    case "checkin":  return bookingJson(facade.checkIn(id));
                    case "checkout": return bookingJson(facade.checkOut(id));
                    case "cancel":   return bookingJson(facade.cancelBooking(id));
                    case "update":   return bookingJson(updateBooking(id, p));
                    case "delete":
                        // Deleting wipes the record for good, so only an administrator may do it.
                        if (!"ADMIN".equals(session.role())) {
                            throw new IllegalStateException(
                                    "Only an administrator can delete a booking. Staff can cancel it instead.");
                        }
                        facade.deleteBooking(id);
                        return map("deleted", id);
                    default: break;
                }
            }
        }

        throw new NoSuchElementException("Endpoint not found: " + method + " " + path);
    }

    private Booking createBooking(Map<String, List<String>> p) throws SQLException {
        String name = value(p, "name").trim();
        String phone = value(p, "phone").trim();

        if (name.isEmpty()) {
            throw new IllegalArgumentException("Guest name is required!");
        }
        if (phone.isEmpty()) {
            throw new IllegalArgumentException("Phone number is required!");
        }

        Guest guest = new Guest(name, phone, value(p, "email").trim());

        return facade.createBooking(guest, integer(p, "roomNumber"),
                date(p, "checkIn"), date(p, "checkOut"), addOns(p));
    }

    private Booking updateBooking(int id, Map<String, List<String>> p) throws SQLException {
        String name = value(p, "name").trim();
        String phone = value(p, "phone").trim();

        if (name.isEmpty()) {
            throw new IllegalArgumentException("Guest name is required!");
        }
        if (phone.isEmpty()) {
            throw new IllegalArgumentException("Phone number is required!");
        }

        Guest guest = new Guest(name, phone, value(p, "email").trim());

        return facade.updateBooking(id, guest, integer(p, "roomNumber"),
                date(p, "checkIn"), date(p, "checkOut"), addOns(p));
    }

    // ---------- JSON views ----------

    private static List<Object> roomList(List<Room> rooms) {
        List<Object> out = new ArrayList<>();
        for (Room r : rooms) {
            out.add(map(
                    "number", r.getRoomNumber(),
                    "type", r.getRoomType(),
                    "rate", r.getBaseRate(),
                    "amenities", r.getAmenities()));
        }
        return out;
    }

    private static List<Object> addOnList() {
        List<Object> out = new ArrayList<>();
        for (AddOn a : AddOn.values()) {
            out.add(map("code", a.name(), "label", a.getLabel(), "price", a.getPrice()));
        }
        return out;
    }

    private static List<Object> bookingList(List<Booking> bookings) {
        List<Object> out = new ArrayList<>();
        for (Booking b : bookings) {
            out.add(bookingJson(b));
        }
        return out;
    }

    private static Map<String, Object> bookingJson(Booking b) {
        List<Object> addOns = new ArrayList<>();
        for (AddOn a : b.getAddOns()) {
            addOns.add(map("code", a.name(), "label", a.getLabel(), "price", a.getPrice()));
        }

        Guest g = b.getGuest();

        return map(
                "id", b.getId() == 0 ? null : b.getId(),
                "status", b.getStatus() == null ? null : b.getStatus().name(),
                "guest", g == null ? null : map("name", g.getName(), "phone", g.getPhone(), "email", g.getEmail()),
                "roomNumber", b.getRoom().getRoomNumber(),
                "roomType", b.getRoom().getRoomType(),
                "rate", b.getRoom().getBaseRate(),
                "checkIn", b.getCheckIn().toString(),
                "checkOut", b.getCheckOut().toString(),
                "nights", b.getPriceDetails().size(),
                "addOns", addOns,
                "roomCharge", b.getRoomCharge(),
                "addOnCharge", b.getAddOnCharge(),
                "total", b.getTotalAmount(),
                "priceDetails", b.getPriceDetails());
    }

    // ---------- Request helpers ----------

    private static List<AddOn> addOns(Map<String, List<String>> p) {
        List<AddOn> result = new ArrayList<>();
        for (String code : p.getOrDefault("addon", new ArrayList<>())) {
            try {
                result.add(AddOn.valueOf(code));
            } catch (IllegalArgumentException e) {
                throw new IllegalArgumentException("Invalid add-on: " + code);
            }
        }
        return result;
    }

    private static String value(Map<String, List<String>> p, String key) {
        List<String> values = p.get(key);
        return values == null || values.isEmpty() ? "" : values.get(0);
    }

    private static LocalDate date(Map<String, List<String>> p, String key) {
        String v = value(p, key);
        if (v.isEmpty()) {
            throw new IllegalArgumentException("Please select " + key + ".");
        }
        return LocalDate.parse(v);
    }

    private static int integer(Map<String, List<String>> p, String key) {
        String v = value(p, key);
        if (v.isEmpty()) {
            throw new IllegalArgumentException("Please select a room.");
        }
        return Integer.parseInt(v);
    }

    private static int parseId(String s) {
        try {
            return Integer.parseInt(s);
        } catch (NumberFormatException e) {
            throw new NoSuchElementException("Booking not found: " + s);
        }
    }

    private static Map<String, List<String>> parseForm(String raw) {
        Map<String, List<String>> map = new LinkedHashMap<>();
        if (raw == null || raw.isEmpty()) {
            return map;
        }
        for (String pair : raw.split("&")) {
            int eq = pair.indexOf('=');
            String key = decode(eq < 0 ? pair : pair.substring(0, eq));
            String val = eq < 0 ? "" : decode(pair.substring(eq + 1));
            map.computeIfAbsent(key, k -> new ArrayList<>()).add(val);
        }
        return map;
    }

    private static String decode(String s) {
        return URLDecoder.decode(s, StandardCharsets.UTF_8);
    }

    private static Map<String, Object> map(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            m.put((String) kv[i], kv[i + 1]);
        }
        return m;
    }

    private static Map<String, Object> error(String message) {
        return map("error", message == null ? "Something went wrong." : message);
    }

    private static void sendJson(HttpExchange ex, int status, Object body) throws IOException {
        byte[] bytes = Json.stringify(body).getBytes(StandardCharsets.UTF_8);
        ex.getResponseHeaders().set("Content-Type", "application/json; charset=utf-8");
        ex.getResponseHeaders().set("Cache-Control", "no-store");
        ex.sendResponseHeaders(status, bytes.length);
        try (OutputStream out = ex.getResponseBody()) {
            out.write(bytes);
        }
    }

    // ---------- Static files ----------

    private void handleStatic(HttpExchange ex) throws IOException {
        String req = ex.getRequestURI().getPath();
        if ("/".equals(req)) {
            req = "/index.html";
        }

        Path file = webRoot.resolve(req.substring(1)).normalize();

        if (!file.startsWith(webRoot) || !Files.isRegularFile(file)) {
            byte[] msg = "Not found".getBytes(StandardCharsets.UTF_8);
            ex.sendResponseHeaders(404, msg.length);
            try (OutputStream out = ex.getResponseBody()) {
                out.write(msg);
            }
            return;
        }

        byte[] bytes = Files.readAllBytes(file);
        ex.getResponseHeaders().set("Content-Type", contentType(file.getFileName().toString()));
        ex.getResponseHeaders().set("Cache-Control", "no-cache");
        ex.sendResponseHeaders(200, bytes.length);
        try (OutputStream out = ex.getResponseBody()) {
            out.write(bytes);
        }
    }

    private static String contentType(String name) {
        if (name.endsWith(".html")) return "text/html; charset=utf-8";
        if (name.endsWith(".css")) return "text/css; charset=utf-8";
        if (name.endsWith(".js")) return "application/javascript; charset=utf-8";
        if (name.endsWith(".svg")) return "image/svg+xml";
        if (name.endsWith(".png")) return "image/png";
        if (name.endsWith(".ico")) return "image/x-icon";
        return "application/octet-stream";
    }
}

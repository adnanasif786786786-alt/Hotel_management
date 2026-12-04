import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;

//MySQL access for extra profile details (email, phone, job title, photo).//
//The display name lives in users.full_name, so it is updated by UserRepository.//

public class ProfileRepository {

    public record Profile(String email, String phone, String jobTitle, String avatar) {

        public static Profile empty() {
            return new Profile("", "", "", null);
        }
    }

    public Profile find(int userId) throws SQLException {
        try (Connection c = Database.connect();
             PreparedStatement ps = c.prepareStatement(
                     "SELECT email, phone, job_title, avatar FROM user_profiles WHERE user_id = ?")) {

            ps.setInt(1, userId);

            try (ResultSet rs = ps.executeQuery()) {
                if (!rs.next()) {
                    return Profile.empty();
                }
                return new Profile(
                        rs.getString("email"),
                        rs.getString("phone"),
                        rs.getString("job_title"),
                        rs.getString("avatar"));
            }
        }
    }

    public void saveDetails(int userId, String email, String phone, String jobTitle) throws SQLException {
        try (Connection c = Database.connect();
             PreparedStatement ps = c.prepareStatement(
                     "INSERT INTO user_profiles (user_id, email, phone, job_title) VALUES (?, ?, ?, ?) "
                             + "ON DUPLICATE KEY UPDATE email = VALUES(email), phone = VALUES(phone), job_title = VALUES(job_title)")) {

            ps.setInt(1, userId);
            ps.setString(2, email);
            ps.setString(3, phone);
            ps.setString(4, jobTitle);
            ps.executeUpdate();
        }
    }

    // Appearance choices saved for this account. Returns null if the user never saved any.
    public record Prefs(String theme, String font, String size, String accent) {
    }

    public Prefs findPrefs(int userId) throws SQLException {
        try (Connection c = Database.connect();
             PreparedStatement ps = c.prepareStatement(
                     "SELECT theme, font, size, accent FROM user_prefs WHERE user_id = ?")) {

            ps.setInt(1, userId);

            try (ResultSet rs = ps.executeQuery()) {
                if (!rs.next()) {
                    return null;
                }
                return new Prefs(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4));
            }
        }
    }

    public void savePrefs(int userId, Prefs prefs) throws SQLException {
        try (Connection c = Database.connect();
             PreparedStatement ps = c.prepareStatement(
                     "INSERT INTO user_prefs (user_id, theme, font, size, accent) VALUES (?, ?, ?, ?, ?) "
                             + "ON DUPLICATE KEY UPDATE theme = VALUES(theme), font = VALUES(font), "
                             + "size = VALUES(size), accent = VALUES(accent)")) {

            ps.setInt(1, userId);
            ps.setString(2, prefs.theme());
            ps.setString(3, prefs.font());
            ps.setString(4, prefs.size());
            ps.setString(5, prefs.accent());
            ps.executeUpdate();
        }
    }

    // avatar == null removes the photo.
    public void saveAvatar(int userId, String avatar) throws SQLException {
        try (Connection c = Database.connect();
             PreparedStatement ps = c.prepareStatement(
                     "INSERT INTO user_profiles (user_id, avatar) VALUES (?, ?) "
                             + "ON DUPLICATE KEY UPDATE avatar = VALUES(avatar)")) {

            ps.setInt(1, userId);
            ps.setString(2, avatar);
            ps.executeUpdate();
        }
    }
}

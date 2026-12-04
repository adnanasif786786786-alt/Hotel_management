import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;

//Hotel-wide settings (name and tagline shown in the sidebar, sign-in page and invoices).//

public class SettingsRepository {

    public String get(String key, String fallback) throws SQLException {
        try (Connection c = Database.connect();
             PreparedStatement ps = c.prepareStatement(
                     "SELECT setting_value FROM app_settings WHERE setting_key = ?")) {

            ps.setString(1, key);

            try (ResultSet rs = ps.executeQuery()) {
                return rs.next() ? rs.getString(1) : fallback;
            }
        }
    }

    public void set(String key, String value) throws SQLException {
        try (Connection c = Database.connect();
             PreparedStatement ps = c.prepareStatement(
                     "INSERT INTO app_settings (setting_key, setting_value) VALUES (?, ?) "
                             + "ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)")) {

            ps.setString(1, key);
            ps.setString(2, value);
            ps.executeUpdate();
        }
    }
}

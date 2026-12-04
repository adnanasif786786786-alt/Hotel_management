import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;

//MySQL access for staff accounts.//

public class UserRepository {

    public record User(int id, String username, String passwordHash, String fullName, String role) {
    }

    public User findByUsername(String username) throws SQLException {
        try (Connection c = Database.connect();
             PreparedStatement ps = c.prepareStatement(
                     "SELECT id, username, password_hash, full_name, role FROM users WHERE username = ?")) {

            ps.setString(1, username);

            try (ResultSet rs = ps.executeQuery()) {
                if (!rs.next()) {
                    return null;
                }
                return new User(
                        rs.getInt("id"),
                        rs.getString("username"),
                        rs.getString("password_hash"),
                        rs.getString("full_name"),
                        rs.getString("role"));
            }
        }
    }

    public User findFirstByRole(String role) throws SQLException {
        try (Connection c = Database.connect();
             PreparedStatement ps = c.prepareStatement(
                     "SELECT id, username, password_hash, full_name, role FROM users WHERE role = ? ORDER BY id LIMIT 1")) {

            ps.setString(1, role);

            try (ResultSet rs = ps.executeQuery()) {
                if (!rs.next()) {
                    return null;
                }
                return new User(
                        rs.getInt("id"),
                        rs.getString("username"),
                        rs.getString("password_hash"),
                        rs.getString("full_name"),
                        rs.getString("role"));
            }
        }
    }

    public java.util.List<User> findAll() throws SQLException {
        java.util.List<User> out = new java.util.ArrayList<>();
        try (Connection c = Database.connect();
             PreparedStatement ps = c.prepareStatement(
                     "SELECT id, username, '' AS password_hash, full_name, role FROM users ORDER BY role, full_name");
             ResultSet rs = ps.executeQuery()) {

            while (rs.next()) {
                out.add(new User(
                        rs.getInt("id"),
                        rs.getString("username"),
                        "",
                        rs.getString("full_name"),
                        rs.getString("role")));
            }
        }
        return out;
    }

    public long count() throws SQLException {
        try (Connection c = Database.connect();
             PreparedStatement ps = c.prepareStatement("SELECT COUNT(*) FROM users");
             ResultSet rs = ps.executeQuery()) {
            rs.next();
            return rs.getLong(1);
        }
    }

    public void updateFullName(int userId, String fullName) throws SQLException {
        try (Connection c = Database.connect();
             PreparedStatement ps = c.prepareStatement("UPDATE users SET full_name = ? WHERE id = ?")) {

            ps.setString(1, fullName);
            ps.setInt(2, userId);
            ps.executeUpdate();
        }
    }

    public void updatePasswordHash(String username, String passwordHash) throws SQLException {
        try (Connection c = Database.connect();
             PreparedStatement ps = c.prepareStatement(
                     "UPDATE users SET password_hash = ? WHERE username = ?")) {

            ps.setString(1, passwordHash);
            ps.setString(2, username);
            ps.executeUpdate();
        }
    }

    public void insert(String username, String passwordHash, String fullName, String role) throws SQLException {
        try (Connection c = Database.connect();
             PreparedStatement ps = c.prepareStatement(
                     "INSERT INTO users (username, password_hash, full_name, role) VALUES (?, ?, ?, ?)")) {

            ps.setString(1, username);
            ps.setString(2, passwordHash);
            ps.setString(3, fullName);
            ps.setString(4, role);
            ps.executeUpdate();
        }
    }
}

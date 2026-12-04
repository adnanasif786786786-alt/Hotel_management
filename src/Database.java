import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.Properties;

//Handles the MySQL connection settings and creates the schema on startup.//
//Settings come from db.properties, and environment variables (DB_HOST, DB_USER, ...) override them.//

public final class Database {

    private static final String PARAMS =
            "?useSSL=false&allowPublicKeyRetrieval=true"
                    + "&serverTimezone=UTC&characterEncoding=utf8";

    private static final Properties config = new Properties();

    private static String host;
    private static String port;
    private static String name;
    private static String user;
    private static String password;

    private Database() {
    }

    public static void loadConfig() throws IOException {
        Path file = Paths.get("db.properties");

        if (Files.exists(file)) {
            try (InputStream in = Files.newInputStream(file)) {
                config.load(in);
            }
        }

        host = setting("DB_HOST", "db.host", "localhost");
        port = setting("DB_PORT", "db.port", "3306");
        name = setting("DB_NAME", "db.name", "hotel_db");
        user = setting("DB_USER", "db.user", "root");
        password = setting("DB_PASSWORD", "db.password", "");
    }

    // Hosting platforms (Render, etc.) provide the port in PORT; locally db.properties is used.
    public static int serverPort() {
        String env = System.getenv("PORT");
        if (env != null && !env.isBlank()) {
            return Integer.parseInt(env.trim());
        }
        return Integer.parseInt(config.getProperty("server.port", "8080").trim());
    }

    private static String setting(String envKey, String propKey, String defaultValue) {
        String env = System.getenv(envKey);
        return env != null ? env : config.getProperty(propKey, defaultValue);
    }

    private static String serverUrl() {
        return "jdbc:mysql://" + host + ":" + port + "/";
    }

    private static String databaseUrl() {
        return serverUrl() + name + PARAMS;
    }

    public static Connection connect() throws SQLException {
        return DriverManager.getConnection(databaseUrl(), user, password);
    }

    // Runs db/schema.sql. Every statement is idempotent, so it is safe to run on each start.
    public static void initialize() throws IOException, SQLException {
        String schema = Files.readString(Paths.get("db", "schema.sql"), StandardCharsets.UTF_8);

        try (Connection c = DriverManager.getConnection(serverUrl() + PARAMS, user, password);
             Statement st = c.createStatement()) {

            for (String sql : schema.split(";")) {
                if (!sql.isBlank()) {
                    st.execute(sql.trim());
                }
            }
        }
    }
}

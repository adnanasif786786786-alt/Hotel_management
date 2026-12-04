import java.sql.SQLException;

//Entry point. Connects to MySQL, creates the schema if needed, and starts the web UI.//
//Open http://localhost:8080 in the browser after starting.//

public class Main {

    public static void main(String[] args) throws Exception {

        Database.loadConfig();

        try {
            Database.initialize();
        } catch (SQLException e) {
            System.out.println("MySQL se connect nahi ho saka: " + e.getMessage());
            System.out.println("XAMPP Control Panel mein MySQL start karein, phir dobara run karein.");
            return;
        }

        UserRepository users = new UserRepository();
        if (users.count() == 0) {
            users.insert("admin", Auth.hashPassword("admin123"), "Administrator", "ADMIN");
            System.out.println("Pehla admin account bana: username 'admin', password 'admin123'.");
            System.out.println("WARNING: Is password ko login ke baad change karein.");
        }

        int port = Database.serverPort();

        WebServer server = new WebServer(port, new ReservationFacade(new HotelRepository()),
                users, new ProfileRepository(), new SettingsRepository());
        server.start();

        System.out.println("Hotel Reservation System chal raha hai: http://localhost:" + port);
    }
}

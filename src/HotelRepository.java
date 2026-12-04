import java.sql.Connection;
import java.sql.Date;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

//All MySQL access lives here. The business rules stay in ReservationFacade.//

public class HotelRepository {

    // ---------- Rooms ----------

    public List<Room> findAllRooms() throws SQLException {
        try (Connection c = Database.connect()) {
            return queryRooms(c);
        }
    }

    public Room findRoom(int roomNumber) throws SQLException {
        try (Connection c = Database.connect();
             PreparedStatement ps = c.prepareStatement(
                     "SELECT room_type FROM rooms WHERE room_number = ?")) {

            ps.setInt(1, roomNumber);

            try (ResultSet rs = ps.executeQuery()) {
                return rs.next() ? createRoom(rs.getString("room_type"), roomNumber) : null;
            }
        }
    }

    // Rooms with no active (non-cancelled) booking overlapping the given stay.
    public List<Room> findAvailableRooms(LocalDate checkIn, LocalDate checkOut) throws SQLException {
        return findAvailableRooms(checkIn, checkOut, null);
    }

    // ignoreBookingId lets a booking being edited keep its own room in the list,
    // instead of appearing "Booked" against itself.
    public List<Room> findAvailableRooms(LocalDate checkIn, LocalDate checkOut,
                                         Integer ignoreBookingId) throws SQLException {
        String sql = "SELECT room_number, room_type FROM rooms r "
                + "WHERE NOT EXISTS (SELECT 1 FROM bookings b "
                + "  WHERE b.room_number = r.room_number "
                + "  AND b.status <> 'CANCELLED' "
                + (ignoreBookingId == null ? "" : "  AND b.id <> ? ")
                + "  AND b.check_in < ? AND b.check_out > ?) "
                + "ORDER BY r.room_number";

        try (Connection c = Database.connect();
             PreparedStatement ps = c.prepareStatement(sql)) {

            int i = 1;
            if (ignoreBookingId != null) {
                ps.setInt(i++, ignoreBookingId);
            }
            ps.setDate(i++, Date.valueOf(checkOut));
            ps.setDate(i, Date.valueOf(checkIn));

            List<Room> rooms = new ArrayList<>();
            try (ResultSet rs = ps.executeQuery()) {
                while (rs.next()) {
                    rooms.add(createRoom(rs.getString("room_type"), rs.getInt("room_number")));
                }
            }
            return rooms;
        }
    }

    // Locks the room row (SELECT ... FOR UPDATE) and checks overlaps inside the caller's transaction.
    public boolean lockRoomIfFree(Connection c, int roomNumber,
                                  LocalDate checkIn, LocalDate checkOut) throws SQLException {
        return lockRoomIfFree(c, roomNumber, checkIn, checkOut, null);
    }

    // ignoreBookingId: the booking being edited must not clash with itself.
    public boolean lockRoomIfFree(Connection c, int roomNumber,
                                  LocalDate checkIn, LocalDate checkOut,
                                  Integer ignoreBookingId) throws SQLException {

        try (PreparedStatement lock = c.prepareStatement(
                "SELECT room_number FROM rooms WHERE room_number = ? FOR UPDATE")) {

            lock.setInt(1, roomNumber);

            try (ResultSet rs = lock.executeQuery()) {
                if (!rs.next()) {
                    return false;
                }
            }
        }

        try (PreparedStatement ps = c.prepareStatement(
                "SELECT COUNT(*) FROM bookings "
                        + "WHERE room_number = ? AND status <> 'CANCELLED' "
                        + "AND check_in < ? AND check_out > ?"
                        + (ignoreBookingId == null ? "" : " AND id <> ?"))) {

            ps.setInt(1, roomNumber);
            ps.setDate(2, Date.valueOf(checkOut));
            ps.setDate(3, Date.valueOf(checkIn));
            if (ignoreBookingId != null) {
                ps.setInt(4, ignoreBookingId);
            }

            try (ResultSet rs = ps.executeQuery()) {
                rs.next();
                return rs.getInt(1) == 0;
            }
        }
    }

    // ---------- Bookings ----------

    public void saveBooking(Connection c, Booking b) throws SQLException {
        Guest g = b.getGuest();
        long guestId;

        try (PreparedStatement ps = c.prepareStatement(
                "INSERT INTO guests (name, phone, email) VALUES (?, ?, ?)",
                Statement.RETURN_GENERATED_KEYS)) {

            ps.setString(1, g.getName());
            ps.setString(2, g.getPhone());
            ps.setString(3, g.getEmail());
            ps.executeUpdate();

            try (ResultSet keys = ps.getGeneratedKeys()) {
                keys.next();
                guestId = keys.getLong(1);
            }
        }

        try (PreparedStatement ps = c.prepareStatement(
                "INSERT INTO bookings (guest_id, room_number, check_in, check_out, "
                        + "room_charge, addon_charge, total_amount, status) "
                        + "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                Statement.RETURN_GENERATED_KEYS)) {

            ps.setLong(1, guestId);
            ps.setInt(2, b.getRoom().getRoomNumber());
            ps.setDate(3, Date.valueOf(b.getCheckIn()));
            ps.setDate(4, Date.valueOf(b.getCheckOut()));
            ps.setDouble(5, b.getRoomCharge());
            ps.setDouble(6, b.getAddOnCharge());
            ps.setDouble(7, b.getTotalAmount());
            ps.setString(8, b.getStatus().name());
            ps.executeUpdate();

            try (ResultSet keys = ps.getGeneratedKeys()) {
                keys.next();
                b.setId(keys.getInt(1));
            }
        }

        insertAddOns(c, b);
        insertPriceLines(c, b);
    }

    // Edit an existing booking: guest details, room, dates, price and add-ons.
    // Called inside the caller's transaction, after the room has been locked.
    public void updateBooking(Connection c, Booking b) throws SQLException {
        int guestId;

        try (PreparedStatement ps = c.prepareStatement(
                "SELECT guest_id FROM bookings WHERE id = ? FOR UPDATE")) {

            ps.setInt(1, b.getId());

            try (ResultSet rs = ps.executeQuery()) {
                if (!rs.next()) {
                    throw new SQLException("Booking no longer exists: " + b.getId());
                }
                guestId = rs.getInt(1);
            }
        }

        Guest g = b.getGuest();
        try (PreparedStatement ps = c.prepareStatement(
                "UPDATE guests SET name = ?, phone = ?, email = ? WHERE id = ?")) {

            ps.setString(1, g.getName());
            ps.setString(2, g.getPhone());
            ps.setString(3, g.getEmail());
            ps.setInt(4, guestId);
            ps.executeUpdate();
        }

        try (PreparedStatement ps = c.prepareStatement(
                "UPDATE bookings SET room_number = ?, check_in = ?, check_out = ?, "
                        + "room_charge = ?, addon_charge = ?, total_amount = ? WHERE id = ?")) {

            ps.setInt(1, b.getRoom().getRoomNumber());
            ps.setDate(2, Date.valueOf(b.getCheckIn()));
            ps.setDate(3, Date.valueOf(b.getCheckOut()));
            ps.setDouble(4, b.getRoomCharge());
            ps.setDouble(5, b.getAddOnCharge());
            ps.setDouble(6, b.getTotalAmount());
            ps.setInt(7, b.getId());
            ps.executeUpdate();
        }

        // Add-ons and the per-night breakdown are rewritten from scratch.
        try (PreparedStatement ps = c.prepareStatement(
                "DELETE FROM booking_addons WHERE booking_id = ?")) {
            ps.setInt(1, b.getId());
            ps.executeUpdate();
        }

        try (PreparedStatement ps = c.prepareStatement(
                "DELETE FROM booking_price_lines WHERE booking_id = ?")) {
            ps.setInt(1, b.getId());
            ps.executeUpdate();
        }

        insertAddOns(c, b);
        insertPriceLines(c, b);
    }

    // Removes the booking for good. Add-ons and price lines follow it (ON DELETE CASCADE);
    // the guest row goes too, unless another booking still points at it.
    public void deleteBooking(int bookingId) throws SQLException {
        try (Connection c = Database.connect()) {
            c.setAutoCommit(false);

            try {
                Integer guestId = null;
                try (PreparedStatement ps = c.prepareStatement(
                        "SELECT guest_id FROM bookings WHERE id = ?")) {

                    ps.setInt(1, bookingId);
                    try (ResultSet rs = ps.executeQuery()) {
                        if (rs.next()) {
                            guestId = rs.getInt(1);
                        }
                    }
                }

                try (PreparedStatement ps = c.prepareStatement(
                        "DELETE FROM bookings WHERE id = ?")) {
                    ps.setInt(1, bookingId);
                    ps.executeUpdate();
                }

                if (guestId != null) {
                    try (PreparedStatement ps = c.prepareStatement(
                            "DELETE FROM guests WHERE id = ? "
                                    + "AND NOT EXISTS (SELECT 1 FROM bookings WHERE guest_id = ?)")) {
                        ps.setInt(1, guestId);
                        ps.setInt(2, guestId);
                        ps.executeUpdate();
                    }
                }

                c.commit();

            } catch (SQLException | RuntimeException e) {
                c.rollback();
                throw e;
            }
        }
    }

    private void insertAddOns(Connection c, Booking b) throws SQLException {
        try (PreparedStatement ps = c.prepareStatement(
                "INSERT INTO booking_addons (booking_id, addon, price) VALUES (?, ?, ?)")) {

            for (AddOn addOn : b.getAddOns()) {
                ps.setInt(1, b.getId());
                ps.setString(2, addOn.name());
                ps.setDouble(3, addOn.getPrice());
                ps.addBatch();
            }
            ps.executeBatch();
        }
    }

    private void insertPriceLines(Connection c, Booking b) throws SQLException {
        try (PreparedStatement ps = c.prepareStatement(
                "INSERT INTO booking_price_lines (booking_id, line_no, description) VALUES (?, ?, ?)")) {

            List<String> lines = b.getPriceDetails();
            for (int i = 0; i < lines.size(); i++) {
                ps.setInt(1, b.getId());
                ps.setInt(2, i + 1);
                ps.setString(3, lines.get(i));
                ps.addBatch();
            }
            ps.executeBatch();
        }
    }

    // bookingId == null loads every booking, newest first.
    public List<Booking> findBookings(Integer bookingId) throws SQLException {
        String sql = "SELECT b.id, b.room_number, b.check_in, b.check_out, "
                + "b.room_charge, b.addon_charge, b.status, g.name, g.phone, g.email "
                + "FROM bookings b JOIN guests g ON g.id = b.guest_id "
                + (bookingId == null ? "" : "WHERE b.id = ? ")
                + "ORDER BY b.id DESC";

        try (Connection c = Database.connect()) {
            Map<Integer, Room> rooms = roomsByNumber(c);
            Map<Integer, List<AddOn>> addOns = addOnsByBooking(c);
            Map<Integer, List<String>> lines = priceLinesByBooking(c);

            List<Booking> result = new ArrayList<>();

            try (PreparedStatement ps = c.prepareStatement(sql)) {
                if (bookingId != null) {
                    ps.setInt(1, bookingId);
                }

                try (ResultSet rs = ps.executeQuery()) {
                    while (rs.next()) {
                        int id = rs.getInt("id");

                        Guest guest = new Guest(
                                rs.getString("name"),
                                rs.getString("phone"),
                                rs.getString("email"));

                        Booking b = new Booking(
                                guest,
                                rooms.get(rs.getInt("room_number")),
                                rs.getDate("check_in").toLocalDate(),
                                rs.getDate("check_out").toLocalDate(),
                                addOns.getOrDefault(id, new ArrayList<>()));

                        b.setId(id);
                        b.setStatus(BookingStatus.valueOf(rs.getString("status")));
                        b.setPricing(
                                rs.getDouble("room_charge"),
                                rs.getDouble("addon_charge"),
                                lines.getOrDefault(id, new ArrayList<>()));

                        result.add(b);
                    }
                }
            }
            return result;
        }
    }

    public void updateStatus(int bookingId, BookingStatus status) throws SQLException {
        try (Connection c = Database.connect();
             PreparedStatement ps = c.prepareStatement(
                     "UPDATE bookings SET status = ? WHERE id = ?")) {

            ps.setString(1, status.name());
            ps.setInt(2, bookingId);
            ps.executeUpdate();
        }
    }

    // ---------- Helpers ----------

    private List<Room> queryRooms(Connection c) throws SQLException {
        List<Room> rooms = new ArrayList<>();
        try (PreparedStatement ps = c.prepareStatement(
                "SELECT room_number, room_type FROM rooms ORDER BY room_number");
             ResultSet rs = ps.executeQuery()) {

            while (rs.next()) {
                rooms.add(createRoom(rs.getString("room_type"), rs.getInt("room_number")));
            }
        }
        return rooms;
    }

    private Map<Integer, Room> roomsByNumber(Connection c) throws SQLException {
        Map<Integer, Room> map = new HashMap<>();
        for (Room room : queryRooms(c)) {
            map.put(room.getRoomNumber(), room);
        }
        return map;
    }

    private Map<Integer, List<AddOn>> addOnsByBooking(Connection c) throws SQLException {
        Map<Integer, List<AddOn>> map = new HashMap<>();
        try (PreparedStatement ps = c.prepareStatement(
                "SELECT booking_id, addon FROM booking_addons ORDER BY booking_id");
             ResultSet rs = ps.executeQuery()) {

            while (rs.next()) {
                map.computeIfAbsent(rs.getInt("booking_id"), k -> new ArrayList<>())
                        .add(AddOn.valueOf(rs.getString("addon")));
            }
        }
        return map;
    }

    private Map<Integer, List<String>> priceLinesByBooking(Connection c) throws SQLException {
        Map<Integer, List<String>> map = new HashMap<>();
        try (PreparedStatement ps = c.prepareStatement(
                "SELECT booking_id, description FROM booking_price_lines ORDER BY booking_id, line_no");
             ResultSet rs = ps.executeQuery()) {

            while (rs.next()) {
                map.computeIfAbsent(rs.getInt("booking_id"), k -> new ArrayList<>())
                        .add(rs.getString("description"));
            }
        }
        return map;
    }

    private static Room createRoom(String type, int roomNumber) {
        switch (type) {
            case "DELUXE":
                return new DeluxeRoom(roomNumber);
            case "SUITE":
                return new Suite(roomNumber);
            default:
                return new StandardRoom(roomNumber);
        }
    }
}

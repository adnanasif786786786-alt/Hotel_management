import java.sql.Connection;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;

//This is one of the most important classes in your project.//
//The facade hides all the complicated steps of making a reservation.//
//Instead of calling availability checking, pricing, payment and confirmation separately, we simply call: createBooking()//
//Business rules are the same as the original console version; the data now lives in MySQL.//

public class ReservationFacade {

    private final HotelRepository repo;
    private final PricingService pricingService = new PricingService();
    private final PaymentService paymentService = new PaymentService();

    public ReservationFacade(HotelRepository repo) {
        this.repo = repo;
    }

    // ---------- Rooms ----------

    public List<Room> allRooms() throws SQLException {
        return repo.findAllRooms();
    }

    public List<Room> availableRooms(LocalDate checkIn, LocalDate checkOut) throws SQLException {
        validateDates(checkIn, checkOut);
        return repo.findAvailableRooms(checkIn, checkOut);
    }

    // Used by the edit screen: the booking being edited does not count against itself,
    // and a stay that has already started is allowed (no "dates in the past" check).
    public List<Room> availableRooms(LocalDate checkIn, LocalDate checkOut,
                                     int ignoreBookingId) throws SQLException {
        requireOrder(checkIn, checkOut);
        return repo.findAvailableRooms(checkIn, checkOut, ignoreBookingId);
    }

    // Price preview. Nothing is saved.
    public Booking quote(int roomNumber, LocalDate checkIn, LocalDate checkOut,
                         List<AddOn> addOns) throws SQLException {

        validateDates(checkIn, checkOut);
        Room room = requireRoom(roomNumber);

        Booking booking = new Booking(null, room, checkIn, checkOut, addOns);
        pricingService.calculateBookingPrice(booking);
        return booking;
    }

    // ---------- Bookings ----------

    // Make reservation: build, check availability, price, pay, save.
    public Booking createBooking(Guest guest, int roomNumber,
                                 LocalDate checkIn, LocalDate checkOut,
                                 List<AddOn> addOns) throws SQLException {

        Room room = requireRoom(roomNumber);

        BookingBuilder builder = new BookingBuilder()
                .setGuest(guest)
                .setRoom(room)
                .setDates(checkIn, checkOut);

        for (AddOn addOn : addOns) {
            builder.addAddOn(addOn);
        }

        Booking booking = builder.build();   // validates guest, room, dates

        try (Connection c = Database.connect()) {
            c.setAutoCommit(false);

            try {
                if (!repo.lockRoomIfFree(c, roomNumber, checkIn, checkOut)) {
                    throw new IllegalStateException("Room is not available for the selected dates!");
                }

                pricingService.calculateBookingPrice(booking);

                if (!paymentService.processPayment(booking.getTotalAmount())) {
                    throw new IllegalStateException("Payment Failed!");
                }

                repo.saveBooking(c, booking);
                c.commit();
                return booking;

            } catch (SQLException | RuntimeException e) {
                c.rollback();
                throw e;
            }
        }
    }

    public List<Booking> allBookings() throws SQLException {
        return repo.findBookings(null);
    }

    public Booking findBooking(int bookingId) throws SQLException {
        List<Booking> found = repo.findBookings(bookingId);
        if (found.isEmpty()) {
            throw new NoSuchElementException("Booking not found: " + bookingId);
        }
        return found.get(0);
    }

    // Edit an existing booking. Guest details, room, dates and add-ons can all change;
    // the price is worked out again from the new stay, and the difference is charged or refunded.
    public Booking updateBooking(int bookingId, Guest guest, int roomNumber,
                                 LocalDate checkIn, LocalDate checkOut,
                                 List<AddOn> addOns) throws SQLException {

        Booking existing = findBooking(bookingId);
        BookingStatus status = existing.getStatus();

        if (status == BookingStatus.CANCELLED) {
            throw new IllegalStateException("A cancelled booking cannot be edited!");
        }
        if (status == BookingStatus.CHECKED_OUT) {
            throw new IllegalStateException("A checked-out booking cannot be edited!");
        }

        if (guest == null) {
            throw new IllegalArgumentException("Guest is required!");
        }

        Room room = requireRoom(roomNumber);
        requireOrder(checkIn, checkOut);

        // The stay may already be under way, so only a date that actually moves must stay in the future.
        if (!checkIn.equals(existing.getCheckIn()) && checkIn.isBefore(LocalDate.now())) {
            throw new IllegalArgumentException("Cannot move the check-in date into the past!");
        }
        if (checkOut.isBefore(LocalDate.now())) {
            throw new IllegalArgumentException("Check-out cannot be in the past!");
        }
        if (status == BookingStatus.CHECKED_IN && !checkIn.equals(existing.getCheckIn())) {
            throw new IllegalStateException(
                    "The guest has already checked in, so the check-in date cannot be changed!");
        }

        List<AddOn> unique = new ArrayList<>();
        for (AddOn addOn : addOns) {
            if (!unique.contains(addOn)) {
                unique.add(addOn);
            }
        }

        Booking updated = new Booking(guest, room, checkIn, checkOut, unique);
        updated.setId(bookingId);
        updated.setStatus(status);

        try (Connection c = Database.connect()) {
            c.setAutoCommit(false);

            try {
                if (!repo.lockRoomIfFree(c, roomNumber, checkIn, checkOut, bookingId)) {
                    throw new IllegalStateException("Room is not available for the selected dates!");
                }

                pricingService.calculateBookingPrice(updated);

                double difference = updated.getTotalAmount() - existing.getTotalAmount();
                if (difference > 0 && !paymentService.processPayment(difference)) {
                    throw new IllegalStateException("Payment Failed!");
                }

                repo.updateBooking(c, updated);
                c.commit();

                if (difference < 0) {
                    paymentService.refundPayment(-difference);
                }
                return updated;

            } catch (SQLException | RuntimeException e) {
                c.rollback();
                throw e;
            }
        }
    }

    // Delete a booking permanently. Unlike cancel, nothing is left in the records.
    public void deleteBooking(int bookingId) throws SQLException {
        findBooking(bookingId);        // 404 if the id is unknown
        repo.deleteBooking(bookingId);
    }

    // Check-in
    public Booking checkIn(int bookingId) throws SQLException {
        Booking booking = findBooking(bookingId);

        if (booking.getStatus() != BookingStatus.CONFIRMED) {
            throw new IllegalStateException("Cannot check in!");
        }

        if (!LocalDate.now().equals(booking.getCheckIn())) {
            throw new IllegalStateException("Check-in is only allowed on the booked date!");
        }

        repo.updateStatus(bookingId, BookingStatus.CHECKED_IN);
        booking.setStatus(BookingStatus.CHECKED_IN);
        return booking;
    }

    // Check-out
    public Booking checkOut(int bookingId) throws SQLException {
        Booking booking = findBooking(bookingId);

        if (booking.getStatus() != BookingStatus.CHECKED_IN) {
            throw new IllegalStateException("Guest has not checked in!");
        }

        repo.updateStatus(bookingId, BookingStatus.CHECKED_OUT);
        booking.setStatus(BookingStatus.CHECKED_OUT);
        return booking;
    }

    // Cancel booking (only if at least 24 hours remain before check-in)
    public Booking cancelBooking(int bookingId) throws SQLException {
        Booking booking = findBooking(bookingId);

        if (booking.getStatus() != BookingStatus.CONFIRMED) {
            throw new IllegalStateException("Booking cannot be cancelled!");
        }

        LocalDate today = LocalDate.now();

        long hoursLeft = ChronoUnit.HOURS.between(
                today.atStartOfDay(),
                booking.getCheckIn().atStartOfDay()
        );

        if (hoursLeft < 24) {
            throw new IllegalStateException("Cancellation denied! Less than 24 hours remain.");
        }

        // A CANCELLED booking no longer blocks the room in availability queries.
        repo.updateStatus(bookingId, BookingStatus.CANCELLED);
        booking.setStatus(BookingStatus.CANCELLED);

        paymentService.refundPayment(booking.getTotalAmount());
        return booking;
    }

    // ---------- Dashboard ----------

    public Map<String, Object> dashboard() throws SQLException {
        LocalDate today = LocalDate.now();

        int arrivalsToday = 0;
        int checkedIn = 0;
        int activeBookings = 0;
        double revenue = 0;

        for (Booking b : repo.findBookings(null)) {
            BookingStatus status = b.getStatus();

            if (status == BookingStatus.CONFIRMED) {
                activeBookings++;
                if (b.getCheckIn().equals(today)) {
                    arrivalsToday++;
                }
            } else if (status == BookingStatus.CHECKED_IN) {
                activeBookings++;
                checkedIn++;
            }

            if (status != BookingStatus.CANCELLED) {
                revenue += b.getTotalAmount();
            }
        }

        Map<String, Object> stats = new LinkedHashMap<>();
        stats.put("totalRooms", repo.findAllRooms().size());
        stats.put("availableTonight", repo.findAvailableRooms(today, today.plusDays(1)).size());
        stats.put("arrivalsToday", arrivalsToday);
        stats.put("checkedIn", checkedIn);
        stats.put("activeBookings", activeBookings);
        stats.put("revenue", revenue);
        return stats;
    }

    // ---------- Validation ----------

    private Room requireRoom(int roomNumber) throws SQLException {
        Room room = repo.findRoom(roomNumber);
        if (room == null) {
            throw new IllegalArgumentException("Invalid Room Number!");
        }
        return room;
    }

    private static void validateDates(LocalDate checkIn, LocalDate checkOut) {
        requireOrder(checkIn, checkOut);
        if (checkIn.isBefore(LocalDate.now())) {
            throw new IllegalArgumentException("Cannot book dates in the past!");
        }
    }

    // Present and in the right order, without the "not in the past" rule.
    private static void requireOrder(LocalDate checkIn, LocalDate checkOut) {
        if (checkIn == null || checkOut == null) {
            throw new IllegalArgumentException("Dates are required!");
        }
        if (!checkIn.isBefore(checkOut)) {
            throw new IllegalArgumentException("Check-out must be after check-in!");
        }
    }
}

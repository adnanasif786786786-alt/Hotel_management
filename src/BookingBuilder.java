
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

public class BookingBuilder {

    //Instead of creating a booking with all information at once, we build it step by step//
    //The build() method checks that all required information is provided.//

    private Guest guest;
    private Room room;
    private LocalDate checkIn;
    private LocalDate checkOut;

    private List<AddOn> addOns = new ArrayList<>();

    public BookingBuilder setGuest(Guest guest) {
        this.guest = guest;
        return this;
    }

    public BookingBuilder setRoom(Room room) {
        this.room = room;
        return this;
    }

    public BookingBuilder setDates(LocalDate checkIn,
                                   LocalDate checkOut) {
        this.checkIn = checkIn;
        this.checkOut = checkOut;
        return this;
    }

    public BookingBuilder addAddOn(AddOn addOn) {
        if (!addOns.contains(addOn)) {
            addOns.add(addOn);
        }
        return this;
    }

    public Booking build() {

        if (guest == null) {
            throw new IllegalArgumentException("Guest is required!");
        }

        if (room == null) {
            throw new IllegalArgumentException("Room is required!");
        }

        if (checkIn == null || checkOut == null) {
            throw new IllegalArgumentException("Dates are required!");
        }

        if (!checkIn.isBefore(checkOut)) {
            throw new IllegalArgumentException(
                    "Check-out must be after check-in!"
            );
        }

        if (checkIn.isBefore(LocalDate.now())) {
            throw new IllegalArgumentException(
                    "Cannot book dates in the past!"
            );
        }

        return new Booking(
                guest, room, checkIn, checkOut, addOns
        );
    }
}


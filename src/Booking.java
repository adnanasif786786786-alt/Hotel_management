import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

public class Booking {

    //This class stores all booking details. It is saved in MySQL by HotelRepository.//

    private int id;
    private Guest guest;
    private Room room;
    private LocalDate checkIn;
    private LocalDate checkOut;
    private List<AddOn> addOns;

    private BookingStatus status;

    private double roomCharge;
    private double addOnCharge;
    private double totalAmount;

    private List<String> priceDetails = new ArrayList<>();

    public Booking(Guest guest, Room room,
                   LocalDate checkIn, LocalDate checkOut,
                   List<AddOn> addOns) {

        this.guest = guest;
        this.room = room;
        this.checkIn = checkIn;
        this.checkOut = checkOut;
        this.addOns = new ArrayList<>(addOns);

        this.status = BookingStatus.CONFIRMED;
    }

    public int getId() {
        return id;
    }

    public void setId(int id) {
        this.id = id;
    }

    public Guest getGuest() {
        return guest;
    }

    public Room getRoom() {
        return room;
    }

    public LocalDate getCheckIn() {
        return checkIn;
    }

    public LocalDate getCheckOut() {
        return checkOut;
    }

    public List<AddOn> getAddOns() {
        return new ArrayList<>(addOns);
    }

    public BookingStatus getStatus() {
        return status;
    }

    public void setStatus(BookingStatus status) {
        this.status = status;
    }

    public double getRoomCharge() {
        return roomCharge;
    }

    public double getAddOnCharge() {
        return addOnCharge;
    }

    public double getTotalAmount() {
        return totalAmount;
    }

    public List<String> getPriceDetails() {
        return new ArrayList<>(priceDetails);
    }

    public void setPricing(double roomCharge,
                           double addOnCharge,
                           List<String> priceDetails) {

        this.roomCharge = roomCharge;
        this.addOnCharge = addOnCharge;
        this.totalAmount = roomCharge + addOnCharge;

        this.priceDetails = new ArrayList<>(priceDetails);
    }
}

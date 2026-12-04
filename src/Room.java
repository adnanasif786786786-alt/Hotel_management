import java.util.List;

public abstract class Room {

    //This is our abstract parent class.//
    //It contains common room information. Availability is now stored in MySQL (see HotelRepository).//

    private final int roomNumber;
    private final double baseRate;

    public Room(int roomNumber, double baseRate) {
        this.roomNumber = roomNumber;
        this.baseRate = baseRate;
    }

    public int getRoomNumber() {
        return roomNumber;
    }

    public double getBaseRate() {
        return baseRate;
    }

    public abstract String getRoomType();

    public abstract List<String> getAmenities();
}

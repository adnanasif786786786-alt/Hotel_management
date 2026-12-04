
import java.util.Arrays;
import java.util.List;

public class DeluxeRoom extends Room {

    public DeluxeRoom(int roomNumber) {
        super(roomNumber, 8000);
    }

    @Override
    public String getRoomType() {
        return "Deluxe";
    }

    @Override
    public List<String> getAmenities() {
        return Arrays.asList("WiFi", "TV", "King Bed", "Mini Bar");
    }
}

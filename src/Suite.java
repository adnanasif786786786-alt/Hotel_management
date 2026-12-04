
import java.util.Arrays;
import java.util.List;

public class Suite extends Room {

    public Suite(int roomNumber) {
        super(roomNumber, 12000);
    }

    @Override
    public String getRoomType() {
        return "Suite";
    }

    @Override
    public List<String> getAmenities() {
        return Arrays.asList(
                "WiFi", "TV", "King Bed",
                "Mini Bar", "Living Room", "Jacuzzi"
        );
    }
}

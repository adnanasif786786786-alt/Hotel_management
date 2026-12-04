
import java.util.Arrays;
import java.util.List;

//This is a child class of Room//

public class StandardRoom extends Room {

    public StandardRoom(int roomNumber) {
        super(roomNumber, 5000);
    }

    @Override
    public String getRoomType() {
        return "Standard";
    }

    @Override
    public List<String> getAmenities() {
        return Arrays.asList("WiFi", "TV", "Single Bed");
    }
}

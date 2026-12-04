
import java.time.LocalDate;

//During off-season, the normal room rate applies.//

public class OffSeason implements PricingStrategy {

    @Override
    public double calculatePrice(Room room, LocalDate date) {
        return room.getBaseRate();
    }

    @Override
    public String getStrategyName() {
        return "Off Season";
    }
}


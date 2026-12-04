
import java.time.LocalDate;

//During peak season, room prices increase by 50%.//
//For this project, June, July, August and December are considered peak months.//

public class PeakSeason implements PricingStrategy {

    @Override
    public double calculatePrice(Room room, LocalDate date) {
        return room.getBaseRate() * 1.50;
    }

    @Override
    public String getStrategyName() {
        return "Peak Season";
    }
}

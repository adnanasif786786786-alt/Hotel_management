
import java.time.DayOfWeek;
import java.time.LocalDate;

//Weekend prices increase by 20%.//
//We'll consider Saturday and Sunday as weekends.//

public class WeekendPricing implements PricingStrategy {

    @Override
    public double calculatePrice(Room room, LocalDate date) {
        return room.getBaseRate() * 1.20;
    }

    @Override
    public String getStrategyName() {
        return "Weekend Pricing";
    }
}



import java.time.DayOfWeek;
import java.time.LocalDate;

//This class automatically selects the correct pricing strategy based on the booking date.//
//Weekend pricing has priority over seasonal pricing.//

public class PricingStrategyFactory {

    public static PricingStrategy getStrategy(LocalDate date) {

        // Check weekend first
        DayOfWeek day = date.getDayOfWeek();

        if (day == DayOfWeek.SATURDAY ||
                day == DayOfWeek.SUNDAY) {

            return new WeekendPricing();
        }

        // Check peak season
        int month = date.getMonthValue();

        if (month == 6 || month == 7 ||
                month == 8 || month == 12) {

            return new PeakSeason();
        }

        // Otherwise off-season
        return new OffSeason();
    }
}


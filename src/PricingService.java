
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

//This class calculates the total room price for all nights and the prices of selected add-ons//
//It uses the Strategy Pattern through PricingStrategyFactory.//


public class PricingService {

    public void calculateBookingPrice(Booking booking) {

        Room room = booking.getRoom();

        LocalDate date = booking.getCheckIn();

        double roomTotal = 0;

        List<String> details = new ArrayList<>();

        // Calculate price for each night
        while (date.isBefore(booking.getCheckOut())) {

            PricingStrategy strategy =
                    PricingStrategyFactory.getStrategy(date);

            double nightlyPrice =
                    strategy.calculatePrice(room, date);

            roomTotal += nightlyPrice;

            details.add(
                    date + " - " + strategy.getStrategyName()
                            + " - Rs. " + nightlyPrice
            );

            date = date.plusDays(1);
        }

        // Calculate add-on charges
        double addOnTotal = 0;

        for (AddOn addOn : booking.getAddOns()) {

            addOnTotal += addOn.getPrice();
        }

        booking.setPricing(
                roomTotal,
                addOnTotal,
                details
        );
    }
}


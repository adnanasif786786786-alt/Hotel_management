
import java.time.LocalDate;

//This is an interface. All pricing strategies will implement this interface//


public interface PricingStrategy {

    double calculatePrice(Room room, LocalDate date);

    String getStrategyName();
}

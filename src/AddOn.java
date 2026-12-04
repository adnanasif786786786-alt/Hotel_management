public enum AddOn {

    //This enum stores the optional services, their display labels and prices.//

    BREAKFAST("Breakfast", 1000),
    AIRPORT_PICKUP("Airport Pickup", 2500),
    EXTRA_BED("Extra Bed", 1500),
    LATE_CHECKOUT("Late Checkout", 1000);

    private final String label;
    private final double price;

    AddOn(String label, double price) {
        this.label = label;
        this.price = price;
    }

    public String getLabel() {
        return label;
    }

    public double getPrice() {
        return price;
    }
}

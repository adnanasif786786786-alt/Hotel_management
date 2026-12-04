
//This class generates an itemized invoice.//

public class Invoice {

    public void generateInvoice(Booking booking) {

        System.out.println("\n========== HOTEL INVOICE ==========");

        System.out.println("Guest: "
                + booking.getGuest().getName());

        System.out.println("Phone: "
                + booking.getGuest().getPhone());

        System.out.println("Room Number: "
                + booking.getRoom().getRoomNumber());

        System.out.println("Room Type: "
                + booking.getRoom().getRoomType());

        System.out.println("Check-in: "
                + booking.getCheckIn());

        System.out.println("Check-out: "
                + booking.getCheckOut());

        System.out.println("\nRoom Charges:");

        for (String detail : booking.getPriceDetails()) {
            System.out.println(detail);
        }

        System.out.println("\nAdd-on Charges:");

        for (AddOn addOn : booking.getAddOns()) {

            System.out.println(
                    addOn + " : Rs. " + addOn.getPrice()
            );
        }

        System.out.println("-----------------------------------");

        System.out.println("Room Total: Rs. "
                + booking.getRoomCharge());

        System.out.println("Add-on Total: Rs. "
                + booking.getAddOnCharge());

        System.out.println("GRAND TOTAL: Rs. "
                + booking.getTotalAmount());

        System.out.println("Booking Status: "
                + booking.getStatus());

        System.out.println("===================================");
    }
}

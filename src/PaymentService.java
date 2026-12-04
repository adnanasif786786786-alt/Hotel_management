//This class simulates the payment system. Every payment is accepted.//

public class PaymentService {

    public boolean processPayment(double amount) {
        System.out.println("[PAYMENT] Charged Rs. " + amount);
        return true;
    }

    public void refundPayment(double amount) {
        System.out.println("[REFUND] Refunded Rs. " + amount);
    }
}

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CartView } from "../components/CartView";
import { CheckoutView } from "../components/CheckoutView";
import { OrderConfirmationView } from "../components/OrderConfirmationView";
import { OrderDetailsView } from "../components/OrderDetailsView";
import { OrdersView } from "../components/OrdersView";
import { ProfileView } from "../components/ProfileView";
import type { CartSummary, OrderRecord, Product, UserData } from "../types";

const CUSTOMER: UserData = {
  id: 10,
  full_name: "Alice Customer",
  email: "alice@example.com",
  role: "customer",
  is_active: true,
  phone: "9876543210",
  default_address_line1: "42 MG Road",
  default_city: "Bengaluru",
  default_state: "Karnataka",
  default_postal_code: "560001",
  default_country: "India",
};

const ADMIN: UserData = {
  id: 1,
  full_name: "Admin User",
  email: "admin@example.com",
  role: "admin",
  is_active: true,
};

const SAMPLE_PRODUCT: Product = {
  id: 1,
  name: "Noise-Cancelling Headphones",
  brand: "Sony",
  description: "Wireless ANC headphones",
  category: "Audio",
  price: "2499.00",
  discount_percentage: 20,
  image_url: null,
  stock: 8,
  is_active: true,
};

const SAMPLE_CART: CartSummary = {
  items: [
    {
      id: 1,
      product_id: 1,
      quantity: 2,
      unit_price: "2499.00",
      line_total: "4998.00",
      available_stock: 8,
      stock_warning: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      product: SAMPLE_PRODUCT,
    },
  ],
  total_items: 2,
  subtotal: "4998.00",
  discount_savings: "1250.00",
  shipping_charge: "0.00",
  free_shipping_threshold: "999.00",
  total: "4998.00",
  has_stock_warnings: false,
  warnings: [],
};

const SAMPLE_ORDER: OrderRecord = {
  id: 77,
  order_number: "SR-20261218-AB12CD",
  user_id: 10,
  customer_name: "Alice Customer",
  customer_email: "alice@example.com",
  status: "pending",
  subtotal_amount: "4998.00",
  discount_amount: "1250.00",
  shipping_charge: "0.00",
  total_amount: "4998.00",
  payment_method: "cod",
  payment_status: "pending",
  recipient_name: "Alice Customer",
  recipient_phone: "9876543210",
  recipient_email: "alice@example.com",
  shipping_address: "42 MG Road, Bengaluru, Karnataka, 560001, India",
  notes: "Ring doorbell",
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  items: [
    {
      id: 1,
      product_id: 1,
      product_name_snapshot: "Noise-Cancelling Headphones",
      product_brand_snapshot: "Sony",
      product_category_snapshot: "Audio",
      unit_price_snapshot: "2499.00",
      quantity: 2,
      line_total: "4998.00",
    },
  ],
  status_history: [
    {
      id: 1,
      from_status: null,
      to_status: "pending",
      changed_by_user_id: 10,
      note: "Order placed via Cash on Delivery (COD)",
      created_at: new Date().toISOString(),
    },
  ],
};

describe("Enterprise E-Commerce Workflow Tests", () => {
  beforeEach(() => {
    sessionStorage.setItem("smartreco_token", "fake-jwt-token");
  });

  afterEach(() => {
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it("CartView displays free shipping unlocked and proceeds to checkout", () => {
    const onProceedToCheckout = vi.fn();
    render(
      <CartView
        cart={SAMPLE_CART}
        loading={false}
        error=""
        onUpdateQuantity={vi.fn()}
        onRemoveItem={vi.fn()}
        onProceedToCheckout={onProceedToCheckout}
      />
    );

    expect(
      screen.getByText("You unlocked FREE shipping!")
    ).toBeInTheDocument();
    expect(screen.getByText("−₹1,250")).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: /Proceed to checkout/i })
    );
    expect(onProceedToCheckout).toHaveBeenCalledTimes(1);
  });

  it("CheckoutView marks unconfigured online payment clearly and submits COD order", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            cod_enabled: true,
            online_payment_configured: false,
            provider: null,
            mode: "unconfigured",
            key_id: null,
            message:
              "Online payment gateway is not configured in this environment. Cash on Delivery (COD) is active.",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
    );

    const onPlaceOrder = vi.fn(async () => SAMPLE_ORDER);
    const onOrderConfirmed = vi.fn();

    render(
      <CheckoutView
        user={CUSTOMER}
        cart={SAMPLE_CART}
        onBackToCart={vi.fn()}
        onPlaceOrder={onPlaceOrder}
        onOrderConfirmed={onOrderConfirmed}
      />
    );

    expect(await screen.findByText("Not Configured")).toBeInTheDocument();
    expect(screen.getByDisplayValue("42 MG Road")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: /Confirm COD order/i })
    );

    await waitFor(() => {
      expect(onPlaceOrder).toHaveBeenCalledTimes(1);
      expect(onOrderConfirmed).toHaveBeenCalledWith(SAMPLE_ORDER);
    });
  });

  it("OrderConfirmationView and OrderDetailsView display order number and tracking timeline", () => {
    const onViewDetails = vi.fn();
    render(
      <OrderConfirmationView
        order={SAMPLE_ORDER}
        onViewOrderDetails={onViewDetails}
        onViewMyOrders={vi.fn()}
        onContinueShopping={vi.fn()}
      />
    );
    expect(
      screen.getAllByText("SR-20261218-AB12CD").length
    ).toBeGreaterThanOrEqual(1);
    fireEvent.click(
      screen.getByRole("button", { name: /Track order details/i })
    );
    expect(onViewDetails).toHaveBeenCalledWith(SAMPLE_ORDER);

    render(
      <OrderDetailsView
        order={SAMPLE_ORDER}
        user={CUSTOMER}
        onBack={vi.fn()}
        onOrderChanged={vi.fn()}
        onReorder={vi.fn(async () => {})}
      />
    );
    expect(screen.getByText("Order Tracking Timeline")).toBeInTheDocument();
    expect(
      screen.getByText(/Order placed via Cash on Delivery/i)
    ).toBeInTheDocument();
  });

  it("OrdersView supports admin search, stats, and marking COD payment completed", async () => {
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/orders/admin/all")) {
          return new Response(JSON.stringify([SAMPLE_ORDER]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url.includes("/orders/admin/stats")) {
          return new Response(
            JSON.stringify({
              total_orders: 1,
              pending_orders: 1,
              confirmed_orders: 0,
              processing_orders: 0,
              shipped_orders: 0,
              delivered_orders: 0,
              cancelled_orders: 0,
              total_revenue: 4998,
              paid_revenue: 0,
              pending_cod_amount: 4998,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.includes("/orders/77/payment") && init?.method === "PATCH") {
          return new Response(
            JSON.stringify({ ...SAMPLE_ORDER, payment_status: "completed" }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response(JSON.stringify({}), { status: 200 });
      }
    );
    vi.stubGlobal("fetch", fetchMock);

    render(<OrdersView user={ADMIN} />);
    expect(await screen.findByText("SR-20261218-AB12CD")).toBeInTheDocument();
    expect(screen.getByText("PENDING COD")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Mark COD paid/i }));
    expect(
      await screen.findByText("Order #77 payment marked as completed.")
    ).toBeInTheDocument();
  });

  it("CheckoutView completes Razorpay sandbox flow with backend verification and handles dismissal", async () => {
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/payments/config")) {
          return new Response(
            JSON.stringify({
              cod_enabled: true,
              online_payment_configured: true,
              provider: "razorpay",
              mode: "sandbox",
              key_id: "rzp_test_mock_key",
              message: "Razorpay (sandbox) online payment and COD are available.",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.includes("/payments/online/initiate") && init?.method === "POST") {
          return new Response(
            JSON.stringify({
              order: { ...SAMPLE_ORDER, payment_method: "online", payment_status: "pending" },
              provider: "razorpay",
              mode: "sandbox",
              key_id: "rzp_test_mock_key",
              gateway_order_id: "order_rzp_mock_123",
              amount: "4998.00",
              amount_paise: 499800,
              currency: "INR",
            }),
            { status: 201, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.includes("/payments/online/verify") && init?.method === "POST") {
          return new Response(
            JSON.stringify({
              ...SAMPLE_ORDER,
              payment_method: "online",
              payment_status: "completed",
              status: "confirmed",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.includes("/payments/online/fail") && init?.method === "POST") {
          return new Response(
            JSON.stringify({
              ...SAMPLE_ORDER,
              payment_method: "online",
              payment_status: "failed",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response(JSON.stringify({}), { status: 200 });
      }
    );
    vi.stubGlobal("fetch", fetchMock);

    let capturedOptions: {
      handler: (resp: {
        razorpay_order_id: string;
        razorpay_payment_id: string;
        razorpay_signature: string;
      }) => Promise<void>;
      modal?: {
        ondismiss?: () => Promise<void>;
      };
    } | null = null;

    class MockRazorpay {
      constructor(options: typeof capturedOptions) {
        capturedOptions = options;
      }
      on() {}
      open() {}
    }
    window.Razorpay = MockRazorpay as unknown as typeof window.Razorpay;

    const onOrderConfirmed = vi.fn();
    render(
      <CheckoutView
        user={CUSTOMER}
        cart={SAMPLE_CART}
        onBackToCart={vi.fn()}
        onPlaceOrder={vi.fn()}
        onOrderConfirmed={onOrderConfirmed}
      />
    );

    expect(await screen.findByText("Sandbox Ready")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: /Online Payment/i }));
    fireEvent.click(
      screen.getByRole("button", { name: /Pay online \(Razorpay\)/i })
    );

    await waitFor(() => expect(capturedOptions).not.toBeNull());

    await act(async () => {
      await capturedOptions!.modal?.ondismiss?.();
    });
    expect(
      await screen.findByRole("button", { name: /Retry payment/i })
    ).toBeInTheDocument();

    await act(async () => {
      await capturedOptions!.handler({
        razorpay_order_id: "order_rzp_mock_123",
        razorpay_payment_id: "pay_rzp_mock_456",
        razorpay_signature: "mock_hmac_signature_value",
      });
    });

    await waitFor(() => {
      expect(onOrderConfirmed).toHaveBeenCalledWith(
        expect.objectContaining({
          payment_status: "completed",
          status: "confirmed",
        })
      );
    });
    delete window.Razorpay;
  });

  it("ProfileView saves customer profile and default address", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({ ...CUSTOMER, full_name: "Alice Updated" }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
    );
    const onUserUpdated = vi.fn();
    render(<ProfileView user={CUSTOMER} onUserUpdated={onUserUpdated} />);

    fireEvent.click(
      screen.getByRole("button", { name: /Save profile changes/i })
    );
    expect(
      await screen.findByText("Profile and default shipping address saved.")
    ).toBeInTheDocument();
    expect(onUserUpdated).toHaveBeenCalledTimes(1);
  });
});

import type {
  CheckoutPayload,
  OnlinePaymentInitiateResponse,
  OrderRecord,
  PaymentConfig,
} from "../types";
import { apiRequest } from "./apiClient";

export async function getPaymentConfig(): Promise<PaymentConfig> {
  return apiRequest<PaymentConfig>("/payments/config");
}

export async function initiateOnlinePayment(
  payload: CheckoutPayload
): Promise<OnlinePaymentInitiateResponse> {
  return apiRequest<OnlinePaymentInitiateResponse>("/payments/online/initiate", {
    method: "POST",
    auth: true,
    body: JSON.stringify({ ...payload, payment_method: "online" }),
  });
}

export async function retryOnlinePayment(
  orderId: number
): Promise<OnlinePaymentInitiateResponse> {
  return apiRequest<OnlinePaymentInitiateResponse>(
    `/payments/online/retry/${orderId}`,
    {
      method: "POST",
      auth: true,
    }
  );
}

export async function verifyOnlinePayment(payload: {
  order_id: number;
  gateway_order_id: string;
  gateway_payment_id: string;
  gateway_signature: string;
}): Promise<OrderRecord> {
  return apiRequest<OrderRecord>("/payments/online/verify", {
    method: "POST",
    auth: true,
    body: JSON.stringify(payload),
  });
}

export async function reportOnlinePaymentFailure(payload: {
  order_id: number;
  gateway_payment_id?: string;
  error_code?: string;
  error_description?: string;
  reason?: string;
  cancelled_by_user?: boolean;
  cancel_order?: boolean;
}): Promise<OrderRecord> {
  return apiRequest<OrderRecord>("/payments/online/fail", {
    method: "POST",
    auth: true,
    body: JSON.stringify(payload),
  });
}

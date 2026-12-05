import axios from 'axios';

declare global {
  interface Window {
    Razorpay: any;
  }
}

export interface CreateRazorpayResponse {
  success: boolean;
  keyId: string;
  amount: number;
  currency: string;
  razorpayOrderId: string;
  orderNumber: string;
  isMock: boolean;
}

export const loadRazorpayScript = (): Promise<boolean> =>
  new Promise<boolean>((resolve) => {
    if (window.Razorpay) return resolve(true);
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });

export const verifyMockRazorpayPayment = async (orderId: string, razorpayOrderId: string) => {
  const ts = Date.now();
  const res = await axios.post('/api/payments/razorpay/verify', {
    orderId,
    razorpay_order_id: razorpayOrderId,
    razorpay_payment_id: `pay_mock_${ts}`,
    razorpay_signature: `sig_mock_${ts}`,
  });
  return res.data;
};

export const openLiveRazorpayCheckout = async (params: {
  orderId: string;
  createData: CreateRazorpayResponse;
  paymentMethod?: string;
  prefill?: { name?: string; contact?: string; email?: string };
}): Promise<any> => {
  const ok = await loadRazorpayScript();
  if (!ok) {
    throw new Error('Could not load Razorpay. Check your connection and try again.');
  }

  const { orderId, createData, paymentMethod, prefill } = params;

  return new Promise<any>((resolve, reject) => {
    const rzpOptions: Record<string, any> = {
      key: createData.keyId,
      amount: createData.amount,
      currency: createData.currency,
      name: 'Quick Solutions',
      description: `Order ${createData.orderNumber}`,
      order_id: createData.razorpayOrderId,
      prefill: {
        name: prefill?.name || '',
        contact: prefill?.contact || '',
        email: prefill?.email || '',
      },
      notes: { orderNumber: createData.orderNumber },
      theme: { color: '#3e5ce8' },
      handler: async (resp: any) => {
        try {
          const verifyRes = await axios.post('/api/payments/razorpay/verify', {
            orderId,
            razorpay_order_id: resp.razorpay_order_id,
            razorpay_payment_id: resp.razorpay_payment_id,
            razorpay_signature: resp.razorpay_signature,
          });
          resolve(verifyRes.data);
        } catch (e) {
          reject(e);
        }
      },
      modal: {
        ondismiss: () =>
          reject(
            new Error(
              'Payment was cancelled. Your order is saved as Payment Pending — you can retry payment now or from My Orders.'
            )
          ),
      },
    };

    if (paymentMethod && paymentMethod !== 'COD') {
      rzpOptions.method = {
        upi: paymentMethod === 'UPI',
        card: paymentMethod === 'Card',
        netbanking: paymentMethod === 'NetBanking',
        wallet: paymentMethod === 'Wallet',
        emi: false,
        paylater: false,
      };
    }

    const rzp = new window.Razorpay(rzpOptions);
    rzp.on('payment.failed', (r: any) =>
      reject(new Error(r.error?.description || 'Payment failed. Please try again.'))
    );
    rzp.open();
  });
};

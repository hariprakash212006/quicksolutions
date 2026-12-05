import React from 'react';
import { ShieldCheck, CheckCircle2, XCircle, Loader2, CreditCard } from 'lucide-react';

interface TestPaymentModalProps {
  isOpen: boolean;
  orderNumber: string;
  razorpayOrderId: string;
  amountRupees: number;
  paymentMethod: string;
  loading?: boolean;
  onConfirmSuccess: () => void;
  onDismiss: () => void;
}

export const TestPaymentModal: React.FC<TestPaymentModalProps> = ({
  isOpen,
  orderNumber,
  razorpayOrderId,
  amountRupees,
  paymentMethod,
  loading = false,
  onConfirmSuccess,
  onDismiss,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[220] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-md p-6 shadow-2xl space-y-5">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-brand-50 dark:bg-brand-950/60 border border-brand-200 dark:border-brand-800 flex items-center justify-center">
              <CreditCard className="w-5 h-5 text-brand-600 dark:text-brand-400" />
            </div>
            <div>
              <h3 className="font-extrabold text-base text-slate-900 dark:text-white">
                Test Payment Gateway
              </h3>
              <p className="text-[11px] text-amber-600 dark:text-amber-400 font-semibold">
                Razorpay Mock / Sandbox Mode
              </p>
            </div>
          </div>
          <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300">
            Test Mode
          </span>
        </div>

        <div className="bg-slate-50 dark:bg-slate-800/60 rounded-2xl p-4 space-y-2 text-xs border border-slate-200/70 dark:border-slate-700/70">
          <div className="flex justify-between">
            <span className="text-slate-500 dark:text-slate-400">Order Number</span>
            <span className="font-bold text-slate-900 dark:text-white">#{orderNumber}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500 dark:text-slate-400">Method</span>
            <span className="font-bold text-slate-900 dark:text-white">{paymentMethod}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500 dark:text-slate-400">Gateway Ref</span>
            <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300 truncate max-w-[180px]">
              {razorpayOrderId}
            </span>
          </div>
          <div className="flex justify-between items-baseline pt-2 border-t border-slate-200 dark:border-slate-700">
            <span className="font-bold text-slate-700 dark:text-slate-300">Payable Amount</span>
            <span className="text-lg font-black text-brand-600 dark:text-brand-400">
              ₹{amountRupees.toLocaleString('en-IN')}
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onConfirmSuccess}
            disabled={loading}
            className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-bold text-sm rounded-xl flex items-center justify-center gap-2 shadow-lg transition"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
            {loading ? 'Verifying Payment...' : `Pay ₹${amountRupees.toLocaleString('en-IN')} (Test Success)`}
          </button>

          <button
            type="button"
            onClick={onDismiss}
            disabled={loading}
            className="w-full py-3 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs rounded-xl flex items-center justify-center gap-2 transition"
          >
            <XCircle className="w-4 h-4 text-slate-500" />
            Cancel &amp; Go Back (Keep Pending)
          </button>
        </div>

        <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
          <span>Using backend mock verification — configure real Razorpay keys in .env for live checkout</span>
        </div>
      </div>
    </div>
  );
};

import { ArrowRight, RefreshCw, XCircle } from "lucide-react";
import { api, formatInr } from "../lib/api";
import type { Order, UserProfile } from "../shared/types";

const LIFECYCLE = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];

interface OrdersViewProps {
  token: string | null;
  user: UserProfile | null;
  orders: Order[];
  onOrderUpdated: (order: Order) => void;
  onRefresh: () => void;
  onOpenAuth: () => void;
  onNotify: (msg: string, tone?: "ok" | "error") => void;
}

export function OrdersView({
  token,
  user,
  orders,
  onOrderUpdated,
  onRefresh,
  onOpenAuth,
  onNotify,
}: OrdersViewProps) {
  if (!user || !token) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-20 text-center">
        <h1 className="font-display text-2xl font-semibold text-[#111315]">Track live orders</h1>
        <p className="mt-2 text-sm text-[#555D66]">
          Sign in or start a session to place orders and watch status updates push in real time.
        </p>
        <button
          onClick={onOpenAuth}
          className="mt-5 rounded-lg bg-[#D9480F] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#B43B0B]"
        >
          Sign In / Start Session
        </button>
      </div>
    );
  }

  const handleAdvance = async (orderId: string) => {
    try {
      const updated = await api.advanceOrder(token, orderId);
      onOrderUpdated(updated);
      onNotify(`Order ${updated.id} moved to ${updated.status.replaceAll("_", " ")}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not advance order.", "error");
    }
  };

  const handleCancel = async (orderId: string) => {
    try {
      const updated = await api.cancelOrder(token, orderId, "Cancelled from Orders view");
      onOrderUpdated(updated);
      onNotify(`Order ${updated.id} cancelled.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not cancel order.", "error");
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-6 py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#111315]">
            Your Orders
          </h1>
          <p className="mt-1 text-sm text-[#555D66]">
            Status advances automatically via the server simulator and streams live over SSE.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EB] bg-white px-3.5 py-2 text-xs font-medium text-[#111315] hover:bg-[#F3F4F6]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      {orders.length === 0 ? (
        <div className="rounded-xl border border-[#E4E7EB] bg-white px-6 py-16 text-center">
          <p className="text-sm text-[#555D66]">No orders yet.</p>
          <p className="mt-1 text-xs text-[#6B7280]">
            Ask Genie to place an order or add dishes from the Restaurants tab.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {orders.map((ord) => {
            const idx = LIFECYCLE.indexOf(ord.status);
            const canAdvance = ord.status !== "DELIVERED" && ord.status !== "CANCELLED";
            const canCancel =
              ord.status === "PLACED" ||
              ord.status === "ACCEPTED" ||
              ord.status === "PREPARING";

            return (
              <div key={ord.id} className="rounded-xl border border-[#E4E7EB] bg-white p-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-lg font-semibold text-[#111315]">
                        {ord.restaurant_name}
                      </h2>
                      <span className="font-mono text-xs text-[#555D66]">{ord.id}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#555D66]">
                      <span
                        className={
                          ord.status === "CANCELLED"
                            ? "font-semibold text-red-700"
                            : ord.status === "DELIVERED"
                              ? "font-semibold text-emerald-700"
                              : "font-semibold text-[#D9480F]"
                        }
                      >
                        {ord.status.replaceAll("_", " ")}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums text-[#111315]">
                        {formatInr(ord.total)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{ord.eta_minutes} min ETA</span>
                      <span aria-hidden="true">·</span>
                      <span>Confirm ID: <span className="font-mono">{ord.confirmation_id}</span></span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {canAdvance && (
                      <button
                        type="button"
                        onClick={() => void handleAdvance(ord.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#E4E7EB] bg-white px-3 py-1.5 text-xs font-medium text-[#111315] hover:bg-[#F3F4F6]"
                      >
                        Advance Status
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {canCancel && (
                      <button
                        type="button"
                        onClick={() => void handleCancel(ord.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Cancel
                      </button>
                    )}
                  </div>
                </div>

                {/* Progress Steps */}
                <div className="mt-5 grid grid-cols-5 gap-2">
                  {LIFECYCLE.map((step, i) => (
                    <div key={step}>
                      <div
                        className={`h-1.5 rounded-full ${
                          ord.status === "CANCELLED"
                            ? "bg-red-200"
                            : i <= idx
                              ? "bg-[#D9480F]"
                              : "bg-[#E4E7EB]"
                        }`}
                      />
                      <div className="mt-1.5 truncate text-[10px] font-medium text-[#555D66]">
                        {step.replaceAll("_", " ")}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-5 grid grid-cols-1 gap-4 border-t border-[#E4E7EB] pt-4 text-xs sm:grid-cols-2">
                  <div>
                    <div className="mb-1.5 font-semibold text-[#111315]">Items</div>
                    <ul className="space-y-1 text-[#555D66]">
                      {ord.items.map((item) => (
                        <li key={item.dish_id} className="flex justify-between gap-2">
                          <span>
                            {item.quantity}x {item.name}
                          </span>
                          <span className="font-mono tabular-nums text-[#111315]">
                            {formatInr(item.price * item.quantity)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <div className="mb-1.5 font-semibold text-[#111315]">Delivery Address</div>
                    <p className="text-[#555D66]">{ord.delivery_address}</p>
                    <p className="mt-2 text-[#374151]">
                      Latest: {ord.timeline[ord.timeline.length - 1]?.note}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

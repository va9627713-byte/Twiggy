import { useEffect, useState } from "react";
import { ArrowLeft, Copy, Check, Plus, ShoppingBag, Users } from "lucide-react";
import { api, formatInr } from "../lib/api";
import type { DecoratedDish, GroupOrder, UserProfile } from "../shared/types";

interface GroupOrderViewProps {
  code: string;
  token: string | null;
  user: UserProfile | null;
  onExit: () => void;
  onImported: () => void;
  onNotify: (msg: string, tone?: "ok" | "error") => void;
}

export function GroupOrderView({
  code,
  token,
  user,
  onExit,
  onImported,
  onNotify,
}: GroupOrderViewProps) {
  const [group, setGroup] = useState<GroupOrder | null>(null);
  const [menu, setMenu] = useState<DecoratedDish[]>([]);
  const [friendName, setFriendName] = useState(user?.name ?? "");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const load = async () => {
    try {
      setLoading(true);
      const data = await api.getGroupOrder(code);
      setGroup(data.group);
      setMenu(data.menu);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Group order not found.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 6000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  const handleCopy = async () => {
    const shareUrl = `${window.location.origin}/#group=${code}`;
    await navigator.clipboard.writeText(shareUrl).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleAdd = async (dish: DecoratedDish) => {
    const who = friendName.trim() || "Friend";
    try {
      const updated = await api.addGroupItem(code, dish.id, 1, who);
      setGroup(updated);
      onNotify(`Added ${dish.name} for ${who}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not add dish", "error");
    }
  };

  const handleImport = async () => {
    if (!token) {
      onNotify("Sign in as the host to import this group order.", "error");
      return;
    }
    try {
      await api.importGroupOrder(token, code);
      onNotify("Imported group items into your cart (guardrails verified).");
      onImported();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not import items", "error");
    }
  };

  if (loading && !group) {
    return (
      <div className="mx-auto max-w-5xl px-6 py-12 text-sm text-[#555D66]">
        Loading group order...
      </div>
    );
  }

  if (error || !group) {
    return (
      <div className="mx-auto max-w-5xl px-6 py-12">
        <p className="text-sm text-red-700">{error ?? "Group order not found."}</p>
        <button
          onClick={onExit}
          className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EB] bg-white px-4 py-2 text-sm font-medium text-[#111315]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Twiggy Genie
        </button>
      </div>
    );
  }

  const isHost = user && user.id === group.host_user_id;

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-[#E4E7EB] pb-5">
        <div>
          <button
            onClick={onExit}
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-[#555D66] hover:text-[#111315]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Genie
          </button>
          <h1 className="font-display text-2xl font-semibold text-[#111315]">
            Group Order · {group.restaurant_name}
          </h1>
          <p className="mt-1 text-xs text-[#555D66]">
            Hosted by {group.host_name} · {group.city} · Code{" "}
            <span className="font-mono text-[#111315]">{group.code}</span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EB] bg-white px-3.5 py-2 text-xs font-medium text-[#111315] hover:bg-[#F3F4F6]"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-700" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Link Copied" : "Copy Share Link"}
          </button>
          {isHost && (
            <button
              onClick={handleImport}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#D9480F] px-4 py-2 text-xs font-medium text-white hover:bg-[#B43B0B]"
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              Import to My Cart
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-base font-semibold text-[#111315]">
              Add your dishes
            </h2>
            <div className="flex items-center gap-2">
              <label className="text-xs text-[#555D66]">Your name</label>
              <input
                type="text"
                value={friendName}
                onChange={(e) => setFriendName(e.target.value)}
                placeholder="Priya"
                className="w-40 rounded-lg border border-[#E4E7EB] bg-white px-3 py-1.5 text-sm focus:border-[#D9480F] focus:outline-none"
              />
            </div>
          </div>

          <div className="divide-y divide-[#E4E7EB] rounded-xl border border-[#E4E7EB] bg-white">
            {menu.slice(0, 18).map((dish) => (
              <div key={dish.id} className="flex items-center justify-between gap-4 px-5 py-3.5">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[#111315]">{dish.name}</div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#555D66]">
                    <span
                      className={
                        dish.veg_type === "veg"
                          ? "text-emerald-700"
                          : dish.veg_type === "egg"
                            ? "text-amber-700"
                            : "text-red-700"
                      }
                    >
                      {dish.veg_type === "veg" ? "Veg" : dish.veg_type === "egg" ? "Egg" : "Non-Veg"}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums text-[#111315]">
                      {formatInr(dish.price)}
                    </span>
                    {dish.allergens.length > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Contains {dish.allergens.join(", ")}</span>
                      </>
                    )}
                  </div>
                </div>
                <button
                  onClick={() => handleAdd(dish)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#E4E7EB] bg-white px-3 py-1.5 text-xs font-medium text-[#111315] hover:border-[#D9480F] hover:text-[#D9480F]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </button>
              </div>
            ))}
          </div>
        </div>

        <div>
          <div className="rounded-xl border border-[#E4E7EB] bg-white p-5">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-[#111315]">
              <Users className="h-4 w-4 text-[#D9480F]" />
              Shared Basket ({group.items.reduce((s, i) => s + i.quantity, 0)} items)
            </div>
            {group.items.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#555D66]">
                No dishes added yet. Enter your name and add an item.
              </p>
            ) : (
              <div className="divide-y divide-[#E4E7EB]">
                {group.items.map((item, idx) => (
                  <div key={`${item.dish_id}-${idx}`} className="flex items-start justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-[#111315]">
                        {item.quantity}x {item.name}
                      </div>
                      <div className="text-xs text-[#555D66]">Added by {item.added_by}</div>
                    </div>
                    <span className="shrink-0 font-mono text-xs tabular-nums text-[#111315]">
                      {formatInr(item.price * item.quantity)}
                    </span>
                  </div>
                ))}
              </div>
            )}
            <div className="mt-4 flex items-center justify-between border-t border-[#E4E7EB] pt-3 text-sm font-semibold text-[#111315]">
              <span>Estimated Subtotal</span>
              <span className="font-mono tabular-nums">{formatInr(group.total)}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

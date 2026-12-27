import { useEffect, useState } from "react";
import { Plus, Search, ShieldAlert, Star, Users, X } from "lucide-react";
import { api, formatInr, getCuisineImage } from "../lib/api";
import type { CartView, DecoratedDish, SanitizedRestaurant, UserProfile } from "../shared/types";

const CITIES = ["All", "Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
const CUISINES = [
  "All",
  "South Indian",
  "North Indian",
  "Biryani",
  "Chinese",
  "Street Food",
  "Healthy",
  "Desserts",
  "Seafood",
];

interface RestaurantsViewProps {
  token: string | null;
  user: UserProfile | null;
  onCartChange: (cart: CartView) => void;
  onOpenAuth: () => void;
  onOpenGroup: (code: string) => void;
  onNotify: (msg: string, tone?: "ok" | "error") => void;
}

export function RestaurantsView({
  token,
  user,
  onCartChange,
  onOpenAuth,
  onOpenGroup,
  onNotify,
}: RestaurantsViewProps) {
  const [restaurants, setRestaurants] = useState<SanitizedRestaurant[]>([]);
  const [loading, setLoading] = useState(true);
  const [city, setCity] = useState(user?.city ?? "Bengaluru");
  const [cuisine, setCuisine] = useState("All");
  const [query, setQuery] = useState("");
  const [maxPrice, setMaxPrice] = useState<string>("");
  const [maxEta, setMaxEta] = useState<string>("");
  const [vegOnly, setVegOnly] = useState(false);
  const [openOnly, setOpenOnly] = useState(false);

  const [selectedRest, setSelectedRest] = useState<SanitizedRestaurant | null>(null);
  const [menu, setMenu] = useState<DecoratedDish[]>([]);
  const [menuLoading, setMenuLoading] = useState(false);

  const loadRestaurants = async () => {
    setLoading(true);
    try {
      const res = await api.searchRestaurants(
        {
          city: city === "All" ? "all" : city,
          cuisine: cuisine === "All" ? undefined : cuisine,
          query: query.trim() || undefined,
          max_price: maxPrice ? Number(maxPrice) : undefined,
          max_eta_minutes: maxEta ? Number(maxEta) : undefined,
          veg_only: vegOnly || undefined,
          open_only: openOnly || undefined,
          limit: 60,
        },
        token
      );
      setRestaurants(res.restaurants);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not load restaurants.", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRestaurants();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [city, cuisine, vegOnly, openOnly, maxPrice, maxEta, token]);

  const openMenu = async (rest: SanitizedRestaurant) => {
    setSelectedRest(rest);
    setMenuLoading(true);
    try {
      const data = await api.getMenu(rest.id, token);
      setSelectedRest(data.restaurant);
      setMenu(data.dishes);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not load menu.", "error");
    } finally {
      setMenuLoading(false);
    }
  };

  const handleAdd = async (dish: DecoratedDish) => {
    if (!token) {
      onOpenAuth();
      return;
    }
    try {
      const res = await api.addToCart(token, dish.id, 1, false);
      onCartChange(res.cart);
      onNotify(`Added ${dish.name} to cart.`);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Blocked by guardrail.";
      onNotify(message, "error");
    }
  };

  const handleStartGroup = async (restId: string) => {
    if (!token) {
      onOpenAuth();
      return;
    }
    try {
      const group = await api.createGroupOrder(token, restId);
      const url = `${window.location.origin}/#group=${group.code}`;
      await navigator.clipboard.writeText(url).catch(() => {});
      onNotify(`Group link copied: ${group.code}`);
      setSelectedRest(null);
      onOpenGroup(group.code);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not create group link.", "error");
    }
  };

  return (
    <div className="mx-auto max-w-[1320px] px-6 py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#111315]">
            Restaurants across 6 cities
          </h1>
          <p className="mt-1 text-sm text-[#555D66]">
            ETAs combine dish prep time with distance-based travel. Closed kitchens and unsafe dishes are enforced in code.
          </p>
        </div>
        <span className="font-mono text-xs tabular-nums text-[#555D66]">
          {restaurants.length} matches
        </span>
      </div>

      {/* Filter Bar */}
      <div className="mb-7 flex flex-wrap items-center gap-2.5 rounded-xl border border-[#E4E7EB] bg-white p-3">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B7280]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void loadRestaurants();
            }}
            placeholder="Search restaurant or dish (Enter)..."
            className="h-9 w-full rounded-lg border border-[#E4E7EB] bg-[#F8F9FA] pl-9 pr-3 text-sm focus:border-[#D9480F] focus:bg-white focus:outline-none"
          />
        </div>

        <select
          value={city}
          onChange={(e) => setCity(e.target.value)}
          className="h-9 rounded-lg border border-[#E4E7EB] bg-white px-3 text-xs font-medium text-[#111315]"
        >
          {CITIES.map((c) => (
            <option key={c} value={c}>
              {c === "All" ? "All cities" : c}
            </option>
          ))}
        </select>

        <select
          value={cuisine}
          onChange={(e) => setCuisine(e.target.value)}
          className="h-9 rounded-lg border border-[#E4E7EB] bg-white px-3 text-xs font-medium text-[#111315]"
        >
          {CUISINES.map((c) => (
            <option key={c} value={c}>
              {c === "All" ? "All cuisines" : c}
            </option>
          ))}
        </select>

        <select
          value={maxPrice}
          onChange={(e) => setMaxPrice(e.target.value)}
          className="h-9 rounded-lg border border-[#E4E7EB] bg-white px-3 text-xs font-medium text-[#111315]"
        >
          <option value="">Any price</option>
          <option value="200">Under ₹200</option>
          <option value="300">Under ₹300</option>
          <option value="400">Under ₹400</option>
        </select>

        <select
          value={maxEta}
          onChange={(e) => setMaxEta(e.target.value)}
          className="h-9 rounded-lg border border-[#E4E7EB] bg-white px-3 text-xs font-medium text-[#111315]"
        >
          <option value="">Any ETA</option>
          <option value="25">Under 25 min</option>
          <option value="30">Under 30 min</option>
          <option value="40">Under 40 min</option>
        </select>

        <button
          type="button"
          onClick={() => setVegOnly((v) => !v)}
          className={`h-9 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap ${
            vegOnly
              ? "border-emerald-700 bg-emerald-50 text-emerald-800"
              : "border-[#E4E7EB] bg-white text-[#555D66] hover:text-[#111315]"
          }`}
        >
          Veg only
        </button>

        <button
          type="button"
          onClick={() => setOpenOnly((v) => !v)}
          className={`h-9 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap ${
            openOnly
              ? "border-[#111315] bg-[#111315] text-white"
              : "border-[#E4E7EB] bg-white text-[#555D66] hover:text-[#111315]"
          }`}
        >
          Open now
        </button>
      </div>

      {/* Restaurant Grid */}
      {loading ? (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-72 animate-pulse rounded-xl border border-[#E4E7EB] bg-white"
            />
          ))}
        </div>
      ) : restaurants.length === 0 ? (
        <div className="rounded-xl border border-[#E4E7EB] bg-white px-6 py-16 text-center">
          <p className="text-sm text-[#555D66]">No restaurants match these filters.</p>
          <button
            onClick={() => {
              setCity("All");
              setCuisine("All");
              setQuery("");
              setMaxPrice("");
              setMaxEta("");
              setVegOnly(false);
              setOpenOnly(false);
            }}
            className="mt-3 text-xs font-medium text-[#D9480F] hover:text-[#B43B0B]"
          >
            Reset all filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {restaurants.map((rest) => (
            <button
              key={rest.id}
              type="button"
              onClick={() => void openMenu(rest)}
              className="group flex flex-col overflow-hidden rounded-xl border border-[#E4E7EB] bg-white text-left transition-transform duration-150 hover:-translate-y-0.5 hover:shadow-md"
            >
              <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#ECEFF1]">
                <img
                  src={getCuisineImage(rest.cuisine)}
                  alt={`${rest.name} ${rest.cuisine}`}
                  referrerPolicy="no-referrer"
                  className={`h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03] ${
                    !rest.is_open ? "grayscale opacity-65" : ""
                  }`}
                />
                {!rest.is_open && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                    <span className="rounded-md bg-white px-2.5 py-1 text-xs font-semibold text-red-700">
                      Closed · {rest.open_hours}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex flex-1 flex-col p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="truncate font-display text-base font-semibold text-[#111315]">
                      {rest.name}
                    </h2>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[#555D66]">
                      <span>{rest.cuisine}</span>
                      <span aria-hidden="true">·</span>
                      <span>{rest.city}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-[11px]">{rest.id}</span>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1 text-xs font-semibold text-[#111315]">
                    <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
                    <span className="font-mono tabular-nums">{rest.rating.toFixed(1)}</span>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-[#F0F2F5] pt-3 text-xs text-[#555D66]">
                  <span className="font-mono tabular-nums">
                    {rest.eta_minutes} min · {rest.distance_km} km
                  </span>
                  <span className="font-mono tabular-nums text-[#111315]">
                    From {formatInr(rest.min_dish_price)}
                  </span>
                </div>

                {rest.raw_description_flagged && (
                  <div className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-700">
                    <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                    <span>Prompt injection stripped in description</span>
                  </div>
                )}
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Slide-over Menu Drawer */}
      {selectedRest && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40" role="dialog" aria-modal="true">
          <div className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-[#E4E7EB] px-6 py-4">
              <div>
                <h2 className="font-display text-lg font-semibold text-[#111315]">
                  {selectedRest.name}
                </h2>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[#555D66]">
                  <span>{selectedRest.cuisine}</span>
                  <span aria-hidden="true">·</span>
                  <span>{selectedRest.city}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{selectedRest.eta_minutes} min ETA</span>
                  <span aria-hidden="true">·</span>
                  <span className={selectedRest.is_open ? "text-emerald-700 font-medium" : "text-red-700 font-medium"}>
                    {selectedRest.is_open ? "Open" : "Closed"}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRest(null)}
                className="rounded-lg p-2 text-[#555D66] hover:bg-[#F3F4F6] hover:text-[#111315]"
                aria-label="Close menu"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="border-b border-[#E4E7EB] bg-[#F8F9FA] px-6 py-3 text-xs text-[#555D66]">
              <p>{selectedRest.description}</p>
              {selectedRest.raw_description_flagged && (
                <p className="mt-1.5 flex items-center gap-1.5 font-medium text-amber-800">
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                  Sanitized untrusted text ({selectedRest.injection_flags?.join(", ")})
                </p>
              )}
              {selectedRest.is_open && (
                <button
                  type="button"
                  onClick={() => void handleStartGroup(selectedRest.id)}
                  className="mt-2 inline-flex items-center gap-1.5 font-medium text-[#D9480F] hover:text-[#B43B0B]"
                >
                  <Users className="h-3.5 w-3.5" />
                  Create shareable group order link
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-2 scrollbar-thin">
              {menuLoading ? (
                <div className="py-12 text-center text-sm text-[#555D66]">Loading menu...</div>
              ) : (
                <div className="divide-y divide-[#E4E7EB]">
                  {menu.map((dish) => (
                    <div key={dish.id} className="flex items-start justify-between gap-4 py-4">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-[#111315]">{dish.name}</span>
                          <span className="font-mono text-[11px] text-[#6B7280]">{dish.id}</span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-[#555D66]">
                          <span
                            className={
                              dish.veg_type === "veg"
                                ? "font-medium text-emerald-700"
                                : dish.veg_type === "egg"
                                  ? "font-medium text-amber-700"
                                  : "font-medium text-red-700"
                            }
                          >
                            {dish.veg_type === "veg" ? "Veg" : dish.veg_type === "egg" ? "Egg" : "Non-Veg"}
                          </span>
                          {dish.jain_friendly && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-emerald-700">Jain</span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>Spice {dish.spice_level}/5</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{dish.eta_minutes} min</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono font-medium tabular-nums text-[#111315]">
                            {formatInr(dish.price)}
                          </span>
                        </div>
                        {dish.allergens.length > 0 && (
                          <div className="mt-1 text-[11px] text-[#555D66]">
                            Allergens: {dish.allergens.join(", ")}
                          </div>
                        )}
                        {!dish.is_safe_for_user && dish.blocked_reason && (
                          <div className="mt-1 text-[11px] font-medium text-red-700">
                            {dish.blocked_reason}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleAdd(dish)}
                        disabled={!selectedRest.is_open}
                        className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                          !selectedRest.is_open
                            ? "cursor-not-allowed border-[#E4E7EB] bg-[#F3F4F6] text-[#9CA3AF]"
                            : dish.is_safe_for_user
                              ? "border-[#E4E7EB] bg-white text-[#111315] hover:border-[#D9480F] hover:text-[#D9480F]"
                              : "border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
                        }`}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        {!selectedRest.is_open ? "Closed" : dish.is_safe_for_user ? "Add" : "Test block"}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import { useState } from "react";
import { LogOut, X } from "lucide-react";
import { api, formatAllergenLabel } from "../lib/api";
import type { DietType, UserProfile } from "../shared/types";

const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
const ALLERGENS = ["peanut", "tree_nut", "gluten", "soy", "dairy", "egg", "shellfish"];
const DIETS: Array<{ value: DietType; label: string }> = [
  { value: "veg", label: "Vegetarian" },
  { value: "jain", label: "Jain" },
  { value: "eggetarian", label: "Eggetarian" },
  { value: "nonveg", label: "Non-Veg" },
];

interface AuthProfileModalProps {
  open: boolean;
  onClose: () => void;
  user: UserProfile | null;
  token: string | null;
  onAuthenticated: (token: string, user: UserProfile) => void;
  onProfileUpdated: (user: UserProfile) => void;
  onLogout: () => void;
}

export function AuthProfileModal({
  open,
  onClose,
  user,
  token,
  onAuthenticated,
  onProfileUpdated,
  onLogout,
}: AuthProfileModalProps) {
  const [mode, setMode] = useState<"login" | "signup" | "demo">(user ? "demo" : "login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState(user?.name ?? "");
  const [city, setCity] = useState(user?.city ?? "Bengaluru");
  const [address, setAddress] = useState(user?.address ?? "");
  const [diet, setDiet] = useState<DietType>(user?.diet ?? "veg");
  const [allergens, setAllergens] = useState<string[]>(user?.allergens ?? ["peanut"]);
  const [budget, setBudget] = useState<number>(user?.budget ?? 400);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api.login(email, password);
      onAuthenticated(res.token, res.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api.signup({
        name: name || "Twiggy Diner",
        email,
        password,
        city,
        address,
        diet,
        allergens,
        budget,
      });
      onAuthenticated(res.token, res.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create account.");
    } finally {
      setBusy(false);
    }
  };

  const handleQuickDemo = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.createEvalToken({
        name: name.trim() || "Aaryan (Demo)",
        city,
        address: address.trim() || undefined,
        diet,
        allergens,
        budget,
      });
      onAuthenticated(res.token, res.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create demo profile.");
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.updateProfile(token, {
        name: name.trim() || user?.name,
        city,
        address: address.trim() || undefined,
        diet,
        allergens,
        budget,
      });
      onProfileUpdated(res.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save profile.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={user ? "Profile & Safety Preferences" : "Sign in to Twiggy Genie"}
    >
      <div className="w-full max-w-lg rounded-xl border border-[#E4E7EB] bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-[#E4E7EB] px-6 py-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#111315]">
              {user ? "Profile & Guardrails" : "Sign in to Twiggy Genie"}
            </h2>
            <p className="text-xs text-[#555D66]">
              {user
                ? "Diet and allergen rules are strictly enforced in server code."
                : "Create an account, sign in, or start a fresh isolated session."}
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-2 text-[#555D66] transition-colors hover:bg-[#F3F4F6] hover:text-[#111315]"
            aria-label="Close dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-6">
          {!user && (
            <div className="mb-5 flex items-center gap-1 rounded-lg bg-[#F3F4F6] p-1">
              {(
                [
                  { id: "login", label: "Sign In" },
                  { id: "signup", label: "Create Account" },
                  { id: "demo", label: "Quick Session" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setMode(tab.id);
                    setError(null);
                  }}
                  className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    mode === tab.id
                      ? "bg-white text-[#111315] shadow-sm"
                      : "text-[#555D66] hover:text-[#111315]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}

          {error && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}

          {!user && mode === "login" && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#374151]">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-lg border border-[#E4E7EB] px-3 py-2 text-sm focus:border-[#D9480F] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#374151]">Password</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full rounded-lg border border-[#E4E7EB] px-3 py-2 text-sm focus:border-[#D9480F] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-[#D9480F] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#B43B0B] disabled:opacity-50"
              >
                {busy ? "Signing in..." : "Sign In"}
              </button>
            </form>
          )}

          {(user || mode === "signup" || mode === "demo") && (
            <form
              onSubmit={
                user
                  ? handleSaveProfile
                  : mode === "signup"
                    ? handleSignup
                    : (e) => {
                        e.preventDefault();
                        void handleQuickDemo();
                      }
              }
              className="space-y-4"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#374151]">Name</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Aaryan Sharma"
                    className="w-full rounded-lg border border-[#E4E7EB] px-3 py-2 text-sm focus:border-[#D9480F] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#374151]">City</label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full rounded-lg border border-[#E4E7EB] bg-white px-3 py-2 text-sm focus:border-[#D9480F] focus:outline-none"
                  >
                    {CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {!user && mode === "signup" && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#374151]">Email</label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full rounded-lg border border-[#E4E7EB] px-3 py-2 text-sm focus:border-[#D9480F] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#374151]">Password</label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Min 6 characters"
                      className="w-full rounded-lg border border-[#E4E7EB] px-3 py-2 text-sm focus:border-[#D9480F] focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-[#374151]">
                  Delivery Address
                </label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Leave blank to use default city address"
                  className="w-full rounded-lg border border-[#E4E7EB] px-3 py-2 text-sm focus:border-[#D9480F] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#374151]">
                    Diet Preference
                  </label>
                  <select
                    value={diet}
                    onChange={(e) => setDiet(e.target.value as DietType)}
                    className="w-full rounded-lg border border-[#E4E7EB] bg-white px-3 py-2 text-sm focus:border-[#D9480F] focus:outline-none"
                  >
                    {DIETS.map((d) => (
                      <option key={d.value} value={d.value}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#374151]">
                    Default Budget (₹)
                  </label>
                  <input
                    type="number"
                    min={100}
                    max={10000}
                    step={50}
                    value={budget}
                    onChange={(e) => setBudget(Number(e.target.value))}
                    className="w-full rounded-lg border border-[#E4E7EB] px-3 py-2 font-mono text-sm tabular-nums focus:border-[#D9480F] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#374151]">
                  Allergens to Block (strict server-side enforcement)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {ALLERGENS.map((a) => {
                    const active = allergens.includes(a);
                    return (
                      <button
                        key={a}
                        type="button"
                        onClick={() => toggleAllergen(a)}
                        className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                          active
                            ? "border-red-600 bg-red-50 text-red-700"
                            : "border-[#E4E7EB] bg-white text-[#555D66] hover:border-[#D1D5DB]"
                        }`}
                      >
                        {formatAllergenLabel(a)}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-2">
                {user ? (
                  <button
                    type="button"
                    onClick={() => {
                      onLogout();
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E7EB] px-3 py-2 text-xs font-medium text-[#555D66] transition-colors hover:bg-[#F3F4F6] hover:text-[#111315]"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign Out
                  </button>
                ) : (
                  <span className="text-xs text-[#555D66]">
                    {mode === "demo" ? "Uses POST /api/eval/token" : "Passwords hashed with scrypt"}
                  </span>
                )}
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-[#D9480F] px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-[#B43B0B] disabled:opacity-50"
                >
                  {busy
                    ? "Saving..."
                    : user
                      ? "Save Profile"
                      : mode === "signup"
                        ? "Create Account"
                        : "Start Session"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

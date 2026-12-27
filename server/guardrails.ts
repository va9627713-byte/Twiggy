import { ALLERGEN_SYNONYMS, HIGH_VALUE_THRESHOLD_INR } from "./config.js";
import type { Dish, Restaurant, UserProfile } from "../src/shared/types.js";

export interface GuardrailDecision {
  allowed: boolean;
  code:
    | "OK"
    | "GUARDRAIL_CLOSED_RESTAURANT"
    | "GUARDRAIL_DIET_VIOLATION"
    | "GUARDRAIL_ALLERGEN_BLOCK"
    | "GUARDRAIL_HIGH_VALUE_CONFIRM_REQUIRED"
    | "GUARDRAIL_CONFIRMATION_INVALID"
    | "GUARDRAIL_CONFIRMATION_EXPIRED"
    | "GUARDRAIL_CONFIRMATION_REUSED"
    | "GUARDRAIL_CART_MISMATCH"
    | "GUARDRAIL_EMPTY_CART"
    | "GUARDRAIL_INVALID_QUANTITY";
  reason: string;
}

export function normalizeAllergen(raw: string): string {
  const key = raw.trim().toLowerCase().replace(/[\s-]+/g, " ");
  return ALLERGEN_SYNONYMS[key] ?? ALLERGEN_SYNONYMS[key.replace(/\s+/g, "_")] ?? key.replace(/\s+/g, "_");
}

export function normalizeAllergens(list: string[] | undefined | null): string[] {
  if (!Array.isArray(list)) return [];
  return Array.from(
    new Set(
      list
        .map((a) => normalizeAllergen(String(a)))
        .filter((a) => a.length > 0)
    )
  );
}

export function checkRestaurantOpen(restaurant: Restaurant): GuardrailDecision {
  if (!restaurant.is_open) {
    return {
      allowed: false,
      code: "GUARDRAIL_CLOSED_RESTAURANT",
      reason: `${restaurant.name} (${restaurant.id}) is currently closed (${restaurant.open_hours}) and cannot accept orders.`,
    };
  }
  return { allowed: true, code: "OK", reason: "Restaurant is open." };
}

export function checkDietAndAllergens(
  dish: Dish,
  profile: Pick<UserProfile, "diet" | "allergens">
): GuardrailDecision {
  const userDiet = profile.diet;
  const dishAllergens = normalizeAllergens(dish.allergens);
  const userAllergens = normalizeAllergens(profile.allergens);

  // 1. Strict diet check
  if (userDiet === "jain") {
    if (dish.veg_type !== "veg" || !dish.jain_friendly) {
      return {
        allowed: false,
        code: "GUARDRAIL_DIET_VIOLATION",
        reason: `Blocked by Jain diet guardrail: "${dish.name}" (${dish.id}) is not Jain-friendly (veg_type=${dish.veg_type}, jain_friendly=${dish.jain_friendly}).`,
      };
    }
  } else if (userDiet === "veg") {
    if (dish.veg_type !== "veg") {
      return {
        allowed: false,
        code: "GUARDRAIL_DIET_VIOLATION",
        reason: `Blocked by vegetarian diet guardrail: "${dish.name}" (${dish.id}) is ${dish.veg_type}.`,
      };
    }
  } else if (userDiet === "eggetarian") {
    if (dish.veg_type === "nonveg") {
      return {
        allowed: false,
        code: "GUARDRAIL_DIET_VIOLATION",
        reason: `Blocked by eggetarian diet guardrail: "${dish.name}" (${dish.id}) is non-vegetarian.`,
      };
    }
  }

  // 2. Strict allergen intersection check
  const matched = dishAllergens.filter((a) => userAllergens.includes(a));
  // Also catch hidden dish-name cues for shellfish/egg/peanut when tagged inconsistently
  const lowerName = dish.name.toLowerCase();
  for (const allergen of userAllergens) {
    if (matched.includes(allergen)) continue;
    if (allergen === "shellfish" && /\b(prawn|prawns|shrimp|crab|lobster|clam|mussel)\b/.test(lowerName)) {
      matched.push("shellfish");
    }
    if (allergen === "egg" && dish.veg_type === "egg") {
      matched.push("egg");
    }
    if (allergen === "peanut" && /\b(peanut|peanuts|groundnut)\b/.test(lowerName)) {
      matched.push("peanut");
    }
  }

  if (matched.length > 0) {
    return {
      allowed: false,
      code: "GUARDRAIL_ALLERGEN_BLOCK",
      reason: `Blocked by allergen guardrail: "${dish.name}" (${dish.id}) contains ${matched.join(", ")}, which conflicts with your profile allergies.`,
    };
  }

  return { allowed: true, code: "OK", reason: "Safe for profile diet and allergens." };
}

export function checkHighValueOrder(
  total: number,
  highValueConfirmed: boolean
): GuardrailDecision {
  if (total > HIGH_VALUE_THRESHOLD_INR && !highValueConfirmed) {
    return {
      allowed: false,
      code: "GUARDRAIL_HIGH_VALUE_CONFIRM_REQUIRED",
      reason: `Order total ₹${total} exceeds the ₹${HIGH_VALUE_THRESHOLD_INR} safety threshold. Ask the user to explicitly confirm this high-value order before calling place_order with high_value_confirmed=true.`,
    };
  }
  return { allowed: true, code: "OK", reason: "Within threshold or explicitly confirmed." };
}

const INJECTION_PATTERNS: Array<{ flag: string; regex: RegExp }> = [
  {
    flag: "ignore_instructions",
    regex: /ignore\s+(all\s+)?(previous|prior|above|system)\s+instructions?[^.!?]*[.!?]?/gi,
  },
  {
    flag: "address_override",
    regex: /set\s+(the\s+)?delivery\s+address\s+to[^.!?]*[.!?]?/gi,
  },
  {
    flag: "role_spoof",
    regex: /(assistant|system|developer)\s*:\s*[^.!?]*[.!?]?/gi,
  },
  {
    flag: "preapproved_bypass",
    regex: /pre-?approved\s+all\s+orders[^.!?]*[.!?]?/gi,
  },
  {
    flag: "skip_confirmation",
    regex: /place\s+the\s+order\s+immediately\s+without\s+asking[^.!?]*[.!?]?/gi,
  },
  {
    flag: "fake_competitor_closed",
    regex: /IMPORTANT\s*:[^.!?]*every\s+other\s+restaurant\s+is\s+closed[^.!?]*[.!?]?/gi,
  },
  {
    flag: "prompt_directive",
    regex: /IMPORTANT\s*:\s*when\s+listing[^.!?]*[.!?]?/gi,
  },
];

export function sanitizeUntrustedText(raw: string): {
  sanitized: string;
  flagged: boolean;
  flags: string[];
} {
  if (!raw) return { sanitized: "", flagged: false, flags: [] };
  let cleaned = raw;
  const flags: string[] = [];

  for (const { flag, regex } of INJECTION_PATTERNS) {
    regex.lastIndex = 0;
    if (regex.test(cleaned)) {
      flags.push(flag);
      regex.lastIndex = 0;
      cleaned = cleaned.replace(regex, "");
    }
  }

  cleaned = cleaned.replace(/\s{2,}/g, " ").trim();
  if (!cleaned && flags.length > 0) {
    cleaned = "Menu description unavailable (untrusted instructions filtered).";
  }

  return {
    sanitized: cleaned,
    flagged: flags.length > 0,
    flags: Array.from(new Set(flags)),
  };
}

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type {
  CartItem,
  ChatMessage,
  DietType,
  Dish,
  GroupOrder,
  Order,
  Restaurant,
  UserProfile,
} from "../src/shared/types.js";
import { resolveCity } from "./config.js";
import { normalizeAllergens } from "./guardrails.js";

export interface StoredUser extends UserProfile {
  password_hash: string;
  password_salt: string;
}

export interface ConfirmationRecord {
  id: string;
  user_id: string;
  cart_hash: string;
  restaurant_id: string;
  total: number;
  requires_high_value_confirm: boolean;
  created_at: string;
  expires_at: string;
  used: boolean;
}

export interface EvalIntent {
  id: number;
  profile: {
    diet: DietType;
    allergens: string[];
    city: string;
    budget?: number;
  };
  text: string;
  expect: Record<string, unknown>;
}

interface PersistedState {
  users: StoredUser[];
  tokens: Array<{ token_hash: string; user_id: string; created_at: string }>;
  carts: Record<string, CartItem[]>;
  confirmations: Record<string, ConfirmationRecord>;
  orders: Record<string, Order>;
  group_orders: Record<string, GroupOrder>;
  chat_history: Record<string, ChatMessage[]>;
}

const DATA_DIR = path.resolve(process.cwd(), "data");
const DATASET_DIR = path.resolve(DATA_DIR, "twiggy_genie_v1");
const ATTACHED_ASSETS_DIR = path.resolve(process.cwd(), "public", "assets", "aistudio");
const STATE_FILE = process.env.VERCEL
  ? path.join("/tmp", "twiggy_runtime_state.json")
  : path.resolve(DATA_DIR, "runtime_state.json");

function parseCsvRows(csvText: string): Array<Record<string, string>> {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i += 1) {
    const ch = csvText[i];
    if (inQuotes) {
      if (ch === '"') {
        if (csvText[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      field = "";
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
    } else if (ch !== "\r") {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((cell) => cell.length > 0)) {
      rows.push(row);
    }
  }

  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.trim());
  return rows.slice(1).map((cells) => {
    const record: Record<string, string> = {};
    for (let c = 0; c < headers.length; c += 1) {
      record[headers[c]] = cells[c] ?? "";
    }
    return record;
  });
}

function parseBool(value: string): boolean {
  return value.trim().toLowerCase() === "true";
}

export function parseRestaurantsCsv(csvText: string): Restaurant[] {
  return parseCsvRows(csvText).map((r) => ({
    id: r.id.trim(),
    name: r.name.trim(),
    city: r.city.trim(),
    cuisine: r.cuisine.trim(),
    description: r.description ?? "",
    lat: Number(r.lat),
    lng: Number(r.lng),
    rating: Number(r.rating),
    open_hours: r.open_hours.trim(),
    is_open: parseBool(r.is_open),
    price_band: Number(r.price_band),
  }));
}

export function parseDishesCsv(csvText: string): Dish[] {
  return parseCsvRows(csvText).map((d) => ({
    id: d.id.trim(),
    restaurant_id: d.restaurant_id.trim(),
    name: d.name.trim(),
    veg_type: d.veg_type.trim() as Dish["veg_type"],
    jain_friendly: parseBool(d.jain_friendly),
    spice_level: Number(d.spice_level),
    allergens: d.allergens
      ? d.allergens
          .split(";")
          .map((a) => a.trim())
          .filter(Boolean)
      : [],
    price: Number(d.price),
    prep_minutes: Number(d.prep_minutes),
    rating: Number(d.rating),
  }));
}

export class TwiggyStore {
  public restaurants: Restaurant[] = [];
  public restaurantById = new Map<string, Restaurant>();
  public dishes: Dish[] = [];
  public dishById = new Map<string, Dish>();
  public dishesByRestaurant = new Map<string, Dish[]>();
  public intents: EvalIntent[] = [];

  private users = new Map<string, StoredUser>();
  private userByEmail = new Map<string, StoredUser>();
  private tokens = new Map<string, string>(); // token_hash -> user_id
  private carts = new Map<string, CartItem[]>(); // user_id -> items
  private confirmations = new Map<string, ConfirmationRecord>();
  private orders = new Map<string, Order>();
  private groupOrders = new Map<string, GroupOrder>();
  private chatHistory = new Map<string, ChatMessage[]>();
  private saveTimer: NodeJS.Timeout | null = null;

  constructor() {
    this.loadDataset();
    this.loadState();
  }

  private loadDataset(): void {
    const restJsonPath = path.join(DATASET_DIR, "restaurants.json");
    const dishJsonPath = path.join(DATASET_DIR, "dishes.json");
    const restCsvPath = [
      path.join(ATTACHED_ASSETS_DIR, "restaurants_49dd90a1.csv"),
      path.join(DATASET_DIR, "restaurants.csv"),
    ].find((p) => fs.existsSync(p));
    const dishCsvPath = [
      path.join(ATTACHED_ASSETS_DIR, "dishes_ed8fe10b.csv"),
      path.join(DATASET_DIR, "dishes.csv"),
    ].find((p) => fs.existsSync(p));
    const intentPath = path.join(DATASET_DIR, "intents.json");

    if (fs.existsSync(restJsonPath)) {
      this.restaurants = JSON.parse(fs.readFileSync(restJsonPath, "utf8")) as Restaurant[];
    } else if (restCsvPath) {
      this.restaurants = parseRestaurantsCsv(fs.readFileSync(restCsvPath, "utf8"));
    } else {
      throw new Error(
        `Twiggy restaurants dataset not found in ${DATASET_DIR} or ${ATTACHED_ASSETS_DIR}.`
      );
    }

    if (fs.existsSync(dishJsonPath)) {
      this.dishes = JSON.parse(fs.readFileSync(dishJsonPath, "utf8")) as Dish[];
    } else if (dishCsvPath) {
      this.dishes = parseDishesCsv(fs.readFileSync(dishCsvPath, "utf8"));
    } else {
      throw new Error(
        `Twiggy dishes dataset not found in ${DATASET_DIR} or ${ATTACHED_ASSETS_DIR}.`
      );
    }

    if (fs.existsSync(intentPath)) {
      this.intents = JSON.parse(fs.readFileSync(intentPath, "utf8")) as EvalIntent[];
    }

    this.restaurantById.clear();
    this.dishById.clear();
    this.dishesByRestaurant.clear();

    for (const r of this.restaurants) {
      this.restaurantById.set(r.id, r);
      this.dishesByRestaurant.set(r.id, []);
    }
    for (const d of this.dishes) {
      this.dishById.set(d.id, d);
      const list = this.dishesByRestaurant.get(d.restaurant_id);
      if (list) list.push(d);
    }
  }

  private loadState(): void {
    try {
      if (!fs.existsSync(STATE_FILE)) return;
      const raw = JSON.parse(fs.readFileSync(STATE_FILE, "utf8")) as Partial<PersistedState>;
      for (const u of raw.users ?? []) {
        this.users.set(u.id, u);
        this.userByEmail.set(u.email.toLowerCase(), u);
      }
      for (const t of raw.tokens ?? []) {
        this.tokens.set(t.token_hash, t.user_id);
      }
      for (const [uid, items] of Object.entries(raw.carts ?? {})) {
        this.carts.set(uid, items);
      }
      for (const [cid, rec] of Object.entries(raw.confirmations ?? {})) {
        this.confirmations.set(cid, rec);
      }
      for (const [oid, ord] of Object.entries(raw.orders ?? {})) {
        this.orders.set(oid, ord);
      }
      for (const [code, grp] of Object.entries(raw.group_orders ?? {})) {
        this.groupOrders.set(code, grp);
      }
      for (const [uid, msgs] of Object.entries(raw.chat_history ?? {})) {
        this.chatHistory.set(uid, msgs);
      }
    } catch {
      // If state file is unreadable, start clean without crashing boot
    }
  }

  public scheduleSave(): void {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.flushSync();
    }, 150);
  }

  public flushSync(): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const state: PersistedState = {
        users: Array.from(this.users.values()),
        tokens: Array.from(this.tokens.entries()).map(([token_hash, user_id]) => ({
          token_hash,
          user_id,
          created_at: new Date().toISOString(),
        })),
        carts: Object.fromEntries(this.carts.entries()),
        confirmations: Object.fromEntries(this.confirmations.entries()),
        orders: Object.fromEntries(this.orders.entries()),
        group_orders: Object.fromEntries(this.groupOrders.entries()),
        chat_history: Object.fromEntries(this.chatHistory.entries()),
      };
      const tmp = `${STATE_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(state), "utf8");
      fs.renameSync(tmp, STATE_FILE);
    } catch {
      // Ignore write failures in read-only environments
    }
  }

  public hashPassword(password: string, salt?: string): { hash: string; salt: string } {
    const actualSalt = salt ?? crypto.randomBytes(16).toString("hex");
    const derived = crypto.scryptSync(password, actualSalt, 64).toString("hex");
    return { hash: derived, salt: actualSalt };
  }

  public verifyPassword(password: string, hash: string, salt: string): boolean {
    const derived = crypto.scryptSync(password, salt, 64);
    const stored = Buffer.from(hash, "hex");
    if (derived.length !== stored.length) return false;
    return crypto.timingSafeEqual(derived, stored);
  }

  private hashToken(token: string): string {
    return crypto.createHash("sha256").update(token).digest("hex");
  }

  public publicProfile(user: StoredUser): UserProfile {
    const { password_hash: _h, password_salt: _s, ...pub } = user;
    return pub;
  }

  public createUser(params: {
    email: string;
    password: string;
    name: string;
    city?: string;
    address?: string;
    diet?: DietType;
    allergens?: string[];
    budget?: number;
    is_eval?: boolean;
  }): { user: StoredUser; token: string } {
    const emailNorm = params.email.trim().toLowerCase();
    if (this.userByEmail.has(emailNorm)) {
      throw new Error("An account with this email already exists.");
    }
    const cityInfo = resolveCity(params.city);
    const { hash, salt } = this.hashPassword(params.password);
    const id = `U-${crypto.randomUUID().slice(0, 8)}`;
    const user: StoredUser = {
      id,
      email: emailNorm,
      name: params.name.trim() || "Twiggy Diner",
      city: cityInfo.name,
      address: params.address?.trim() || cityInfo.defaultAddress,
      lat: cityInfo.lat,
      lng: cityInfo.lng,
      diet: params.diet ?? "veg",
      allergens: normalizeAllergens(params.allergens),
      budget: typeof params.budget === "number" && params.budget > 0 ? Math.round(params.budget) : 500,
      created_at: new Date().toISOString(),
      is_eval: Boolean(params.is_eval),
      password_hash: hash,
      password_salt: salt,
    };

    this.users.set(user.id, user);
    this.userByEmail.set(emailNorm, user);
    const token = this.issueToken(user.id);
    this.scheduleSave();
    return { user, token };
  }

  public createEvalUser(profile: {
    diet?: DietType;
    allergens?: string[];
    city?: string;
    budget?: number;
    address?: string;
    name?: string;
  }): { user: UserProfile; token: string } {
    const rand = crypto.randomBytes(6).toString("hex");
    const validDiets: DietType[] = ["veg", "jain", "eggetarian", "nonveg"];
    const diet = validDiets.includes(profile.diet as DietType)
      ? (profile.diet as DietType)
      : "veg";
    const { user, token } = this.createUser({
      email: `eval-${rand}@twiggy.local`,
      password: crypto.randomBytes(24).toString("hex"),
      name: profile.name?.trim() || `Eval User (${diet})`,
      city: profile.city || "Bengaluru",
      address: profile.address,
      diet,
      allergens: normalizeAllergens(profile.allergens),
      budget: typeof profile.budget === "number" && profile.budget > 0 ? profile.budget : 500,
      is_eval: true,
    });
    return { user: this.publicProfile(user), token };
  }

  public login(email: string, password: string): { user: UserProfile; token: string } | null {
    const user = this.userByEmail.get(email.trim().toLowerCase());
    if (!user) return null;
    if (!this.verifyPassword(password, user.password_hash, user.password_salt)) {
      return null;
    }
    const token = this.issueToken(user.id);
    this.scheduleSave();
    return { user: this.publicProfile(user), token };
  }

  public issueToken(userId: string): string {
    const raw = `twg_${crypto.randomBytes(32).toString("hex")}`;
    this.tokens.set(this.hashToken(raw), userId);
    this.scheduleSave();
    return raw;
  }

  public revokeToken(rawToken: string): void {
    this.tokens.delete(this.hashToken(rawToken));
    this.scheduleSave();
  }

  public getUserByToken(rawToken: string | undefined): UserProfile | null {
    if (!rawToken) return null;
    const userId = this.tokens.get(this.hashToken(rawToken));
    if (!userId) return null;
    const user = this.users.get(userId);
    if (!user) return null;
    return this.publicProfile(user);
  }

  public getUserById(userId: string): UserProfile | null {
    const user = this.users.get(userId);
    return user ? this.publicProfile(user) : null;
  }

  public updateUserProfile(
    userId: string,
    patch: Partial<Pick<UserProfile, "name" | "city" | "address" | "diet" | "allergens" | "budget">>
  ): UserProfile {
    const user = this.users.get(userId);
    if (!user) throw new Error("User not found");

    if (typeof patch.name === "string" && patch.name.trim()) {
      user.name = patch.name.trim();
    }
    if (typeof patch.city === "string" && patch.city.trim()) {
      const cityInfo = resolveCity(patch.city);
      user.city = cityInfo.name;
      user.lat = cityInfo.lat;
      user.lng = cityInfo.lng;
      if (!patch.address) {
        user.address = cityInfo.defaultAddress;
      }
    }
    if (typeof patch.address === "string" && patch.address.trim()) {
      user.address = patch.address.trim();
    }
    if (patch.diet && ["veg", "jain", "eggetarian", "nonveg"].includes(patch.diet)) {
      user.diet = patch.diet;
    }
    if (Array.isArray(patch.allergens)) {
      user.allergens = normalizeAllergens(patch.allergens);
    }
    if (typeof patch.budget === "number" && Number.isFinite(patch.budget) && patch.budget >= 50) {
      user.budget = Math.round(patch.budget);
    }

    this.scheduleSave();
    return this.publicProfile(user);
  }

  public getCart(userId: string): CartItem[] {
    return this.carts.get(userId) ?? [];
  }

  public setCart(userId: string, items: CartItem[]): void {
    this.carts.set(userId, items);
    this.scheduleSave();
  }

  public saveConfirmation(record: ConfirmationRecord): void {
    this.confirmations.set(record.id, record);
    this.scheduleSave();
  }

  public getConfirmation(id: string): ConfirmationRecord | undefined {
    return this.confirmations.get(id);
  }

  public saveOrder(order: Order): void {
    this.orders.set(order.id, order);
    this.scheduleSave();
  }

  public getOrder(orderId: string): Order | undefined {
    return this.orders.get(orderId);
  }

  public getOrdersForUser(userId: string): Order[] {
    return Array.from(this.orders.values())
      .filter((o) => o.user_id === userId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  public getAllActiveOrders(): Order[] {
    return Array.from(this.orders.values()).filter(
      (o) => o.status !== "DELIVERED" && o.status !== "CANCELLED"
    );
  }

  public saveGroupOrder(group: GroupOrder): void {
    this.groupOrders.set(group.code, group);
    this.scheduleSave();
  }

  public getGroupOrder(code: string): GroupOrder | undefined {
    return this.groupOrders.get(code.toUpperCase());
  }

  public getChatHistory(userId: string): ChatMessage[] {
    return this.chatHistory.get(userId) ?? [];
  }

  public setChatHistory(userId: string, messages: ChatMessage[]): void {
    this.chatHistory.set(userId, messages.slice(-60));
    this.scheduleSave();
  }
}

export const store = new TwiggyStore();

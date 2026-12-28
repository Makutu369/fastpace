import { createDb } from "./client";
import { plans } from "./schema";

const url = process.env.DATABASE_URL ?? "postgres://recall:recall@127.0.0.1:5433/fastpace";
const { db, pool } = createDb(url, { max: 1 });

export const PLAN_SEED = [
  {
    code: "free",
    name: "Starter",
    description: "For trying Fastpace on your own number.",
    priceMinor: 0,
    currency: "USD",
    interval: "monthly",
    limits: { maxAccounts: 1, maxMessagesPerMonth: 50, maxContacts: 100, maxPendingScheduled: 25 },
    features: [
      "1 WhatsApp number",
      "50 scheduled messages / month",
      "100 saved contacts",
      "Up to 25 queued messages",
      "Delivery receipts & history",
    ],
    isActive: true,
    isPublic: true,
    sortOrder: 0,
  },
  {
    code: "starter",
    name: "Growth",
    description: "For solo operators and small shops sending every day.",
    priceMinor: 900, // $9
    currency: "USD",
    interval: "monthly",
    limits: { maxAccounts: 1, maxMessagesPerMonth: 1500, maxContacts: 2000, maxPendingScheduled: 300 },
    features: [
      "1 WhatsApp number",
      "1,500 scheduled messages / month",
      "2,000 saved contacts",
      "Up to 300 queued messages",
      "Media attachments (image, video, audio, document)",
      "Email support",
    ],
    isActive: true,
    isPublic: true,
    sortOrder: 1,
  },
  {
    code: "business",
    name: "Business",
    description: "For teams running several numbers and a shared inbox history.",
    priceMinor: 2900, // $29
    currency: "USD",
    interval: "monthly",
    limits: { maxAccounts: 3, maxMessagesPerMonth: 6000, maxContacts: 10000, maxPendingScheduled: 1500 },
    features: [
      "3 WhatsApp numbers",
      "6,000 scheduled messages / month",
      "10,000 saved contacts",
      "Up to 1,500 queued messages",
      "Team seats with admin & member roles",
      "Priority email support",
    ],
    isActive: true,
    isPublic: true,
    sortOrder: 2,
  },
  {
    code: "scale",
    name: "Scale",
    description: "For high-volume businesses with multiple locations.",
    priceMinor: 7900, // $79
    currency: "USD",
    interval: "monthly",
    limits: { maxAccounts: 10, maxMessagesPerMonth: 25000, maxContacts: 50000, maxPendingScheduled: 5000 },
    features: [
      "10 WhatsApp numbers",
      "25,000 scheduled messages / month",
      "50,000 saved contacts",
      "Up to 5,000 queued messages",
      "Team seats with admin & member roles",
      "Priority support",
    ],
    isActive: true,
    isPublic: true,
    sortOrder: 3,
  },
] as const;

async function main() {
  for (const plan of PLAN_SEED) {
    await db
      .insert(plans)
      .values({
        ...plan,
        limits: { ...plan.limits },
        features: [...plan.features],
      })
      .onConflictDoUpdate({
        target: plans.code,
        set: {
          name: plan.name,
          description: plan.description,
          priceMinor: plan.priceMinor,
          currency: plan.currency,
          interval: plan.interval,
          limits: { ...plan.limits },
          features: [...plan.features],
          isActive: plan.isActive,
          isPublic: plan.isPublic,
          sortOrder: plan.sortOrder,
          updatedAt: new Date(),
        },
      });
  }
  console.log(`Seeded ${PLAN_SEED.length} plans.`);
}

await main();
await pool.end();

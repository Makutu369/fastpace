import { createDb } from "./client";
import { plans } from "./schema";

const url = process.env.DATABASE_URL ?? "postgres://recall:recall@127.0.0.1:5433/fastpace";
const { db, pool } = createDb(url, { max: 1 });

export const PLAN_SEED = [
  {
    code: "free",
    name: "Free",
    description: "For trying PaceSend on your own number.",
    priceMinor: 0,
    currency: "GHS",
    interval: "monthly",
    limits: {
      maxAccounts: 1,
      maxMessagesPerMonth: 10,
      maxContacts: 100,
      maxPendingScheduled: 10,
      maxStatusPostsPerMonth: 0,
      maxGroupPostsPerMonth: 0,
    },
    features: [
      "10 scheduled messages / month",
      "1 WhatsApp number",
      "100 contacts",
      "Individual chats only",
    ],
    isActive: true,
    isPublic: true,
    sortOrder: 0,
  },
  {
    code: "starter",
    name: "Starter",
    description: "For solo senders getting started.",
    priceMinor: 5000, // GHS 50
    currency: "GHS",
    interval: "monthly",
    limits: {
      maxAccounts: 1,
      maxMessagesPerMonth: 500,
      maxContacts: 500,
      maxPendingScheduled: 100,
      maxStatusPostsPerMonth: 30,
      maxGroupPostsPerMonth: 30,
    },
    features: [
      "500 scheduled messages / month",
      "30 Status posts / month",
      "30 group posts / month",
      "1 WhatsApp number",
      "500 contacts",
    ],
    isActive: true,
    isPublic: true,
    sortOrder: 1,
  },
  {
    code: "growth",
    name: "Growth",
    description: "For shops and teams sending every day.",
    priceMinor: 12000, // GHS 120
    currency: "GHS",
    interval: "monthly",
    limits: {
      maxAccounts: 2,
      maxMessagesPerMonth: 1500,
      maxContacts: 2000,
      maxPendingScheduled: 300,
      maxStatusPostsPerMonth: 90,
      maxGroupPostsPerMonth: 90,
    },
    features: [
      "1,500 scheduled messages / month",
      "90 Status posts / month",
      "90 group posts / month",
      "2 WhatsApp numbers",
      "2,000 contacts",
    ],
    isActive: true,
    isPublic: true,
    sortOrder: 2,
  },
  {
    code: "business",
    name: "Business",
    description: "For busy teams with several numbers.",
    priceMinor: 39900, // GHS 399
    currency: "GHS",
    interval: "monthly",
    limits: {
      maxAccounts: 20,
      maxMessagesPerMonth: null,
      maxContacts: 10000,
      maxPendingScheduled: null,
      maxStatusPostsPerMonth: null,
      maxGroupPostsPerMonth: null,
    },
    features: [
      "Unlimited scheduled messages",
      "Unlimited Status posts",
      "Unlimited group posts",
      "20 WhatsApp numbers",
      "10,000 contacts",
    ],
    isActive: true,
    isPublic: true,
    sortOrder: 3,
  },
  {
    code: "scale",
    name: "Scale",
    description: "Legacy high-volume plan.",
    priceMinor: 7900,
    currency: "USD",
    interval: "monthly",
    limits: {
      maxAccounts: 10,
      maxMessagesPerMonth: 25000,
      maxContacts: 50000,
      maxPendingScheduled: 5000,
      maxStatusPostsPerMonth: null,
      maxGroupPostsPerMonth: null,
    },
    features: [],
    isActive: false,
    isPublic: false,
    sortOrder: 4,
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
          // Clear cached Paystack plans whenever seed pricing changes; the next
          // subscription checkout will create/reuse the correct plan amount.
          paystackPlanCode: null,
          updatedAt: new Date(),
        },
      });
  }
  console.log(`Seeded ${PLAN_SEED.length} plans.`);
}

await main();
await pool.end();

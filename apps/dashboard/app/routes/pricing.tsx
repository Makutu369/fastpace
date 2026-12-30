import { useLoaderData, type LoaderFunctionArgs } from "react-router";
import { FaqSection, MarketingFooter, MarketingNav, PricingSection } from "~/components/marketing";
import type { Plan } from "~/lib/types";
import { serverApi, ServerApiError } from "~/lib/server-api";

export function headers() {
  return {
    "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
  };
}

export async function loader({ request }: LoaderFunctionArgs) {
  try {
    const { plans } = await serverApi<{ plans: Plan[] }>(request, "/plans", { workspaceId: null });
    return { plans };
  } catch (err) {
    if (err instanceof ServerApiError) return { plans: null };
    throw err;
  }
}

export function meta() {
  return [
    { title: "Pricing — Fastpace" },
    {
      name: "description",
      content: "Simple pricing for WhatsApp scheduling. Start free with 50 messages a month, then upgrade in USD or Ghanaian cedis.",
    },
  ];
}

export default function PricingPage() {
  const { plans } = useLoaderData<typeof loader>();
  return (
    <div className="min-h-screen overflow-x-clip bg-paper text-white">
      <MarketingNav variant="pricing" />
      <section className="relative overflow-hidden border-b border-white/[0.07]">
        <div className="relative mx-auto w-full max-w-[1320px] px-5 pt-16 pb-14 text-center sm:px-8 sm:pt-24">
          <h1 className="mx-auto max-w-3xl text-balance font-display text-[50px] font-extrabold leading-[1.03] tracking-[-0.04em] text-white sm:text-[68px]">
            Pay for the messages you send. Nothing else.
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-[19px] leading-relaxed text-ink-soft">
            Every plan includes scheduling, attachments, delivery receipts, contacts and opt-out protection. Start free, upgrade when you&apos;re ready, and cancel renewal whenever you like.
          </p>
        </div>
      </section>
      <PricingSection compact initialPlans={plans} />
      <FaqSection />
      <MarketingFooter />
    </div>
  );
}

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
    { title: "Pricing — PaceSend" },
    {
      name: "description",
      content: "Simple pricing for WhatsApp scheduling, Status and group posting. Start free with 50 messages a month, then upgrade from GHS 50/month.",
    },
  ];
}

export default function PricingPage() {
  const { plans } = useLoaderData<typeof loader>();
  return (
    <div className="min-h-screen overflow-x-clip bg-paper text-white">
      <MarketingNav variant="pricing" />
      <section className="relative overflow-hidden border-b border-white/[0.07]">
        <div className="relative mx-auto w-full max-w-[1320px] px-4 pb-12 pt-10 text-center sm:px-8 sm:pb-14 sm:pt-24">
          <h1 className="mx-auto max-w-3xl text-balance font-display text-[36px] font-extrabold leading-[1.05] tracking-[-0.04em] text-white sm:text-[54px] lg:text-[68px]">
            Pay for the messages you send. Nothing else.
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-[17px] leading-relaxed text-ink-soft sm:mt-5 sm:text-[19px]">
            Every plan includes scheduling, media attachments, delivery receipts, contacts and opt-out protection. Paid plans add Status and group posting plus higher limits. Start free and upgrade whenever you like.
          </p>
        </div>
      </section>
      <PricingSection compact initialPlans={plans} />
      <FaqSection />
      <MarketingFooter />
    </div>
  );
}

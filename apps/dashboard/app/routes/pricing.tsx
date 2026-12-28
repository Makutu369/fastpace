import { FaqSection, MarketingFooter, MarketingNav, PricingSection } from "~/components/marketing";

export function meta() {
  return [
    { title: "Pricing — Fastpace" },
    {
      name: "description",
      content: "Simple USD pricing for WhatsApp scheduling. Start free with 50 messages a month, upgrade from $9/month.",
    },
  ];
}

export default function PricingPage() {
  return (
    <div className="min-h-screen bg-paper">
      <MarketingNav variant="pricing" />
      <section className="relative overflow-hidden border-b border-line/80">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[320px] bg-[radial-gradient(55%_60%_at_50%_0%,rgba(14,122,83,0.07),transparent_70%)]" />
        <div className="relative mx-auto w-full max-w-[1120px] px-5 pt-16 pb-12 sm:px-8 sm:pt-20">
          <div className="max-w-3xl">
            <p className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-ink-mute">Pricing</p>
            <h1 className="mt-4 text-balance text-[42px] font-semibold leading-[1.02] tracking-[-0.045em] text-ink sm:text-[56px]">
              Pay for the messages you send. Nothing else.
            </h1>
            <p className="mt-5 max-w-xl text-[16px] leading-relaxed text-ink-soft">
              Every plan includes scheduling, attachments, delivery receipts, contacts and opt-out protection. Start free,
              upgrade when you&apos;re ready, and cancel renewal whenever you like.
            </p>
          </div>
        </div>
      </section>
      <PricingSection compact />
      <FaqSection />
      <MarketingFooter />
    </div>
  );
}

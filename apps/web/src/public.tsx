import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useState, type ReactNode } from "react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Check,
  CheckCheck,
  CircleDashed,
  Menu,
  MessageCircle,
  Users,
  ChevronDown,
  Layers,
} from "lucide-react";
import { Brand, Problem, Loading } from "./ui";
import { type Plan, useResource, money } from "./data";

const products = [
  {
    id: "messages",
    icon: MessageCircle,
    label: "Messages",
    desc: "Schedule a message for one or more contacts.",
  },
  { id: "groups", icon: Users, label: "Groups", desc: "Plan recurring updates for your WhatsApp groups." },
  {
    id: "status",
    icon: CircleDashed,
    label: "Status",
    desc: "Publish text, photos and videos to a chosen audience.",
  },
  { id: "delivery", icon: CheckCheck, label: "Delivery", desc: "Track sent, delivered and read receipts." },
];
const guidance = [
  [
    "connect",
    "Link your number",
    "Go to Numbers and select Add number. Give your number a label, then select Link by QR. On your phone, open WhatsApp, go to Linked devices and tap Link a device. Scan the code shown in PaceSend.",
  ],
  [
    "messages",
    "Schedule a message",
    "Choose New post, then Message. Select a contact or enter a phone number with its country code. Write the message and attach a file if needed. Under Delivery, check the workspace time zone, set the date and time, then select Schedule message.",
  ],
  [
    "groups",
    "Post to a group",
    "Select Group in the composer. Choose the sending number and sync its groups. Select one group, write the update and choose a delivery time. Group posting requires a plan that includes group posts.",
  ],
  [
    "status",
    "Publish a Status",
    "Choose Status in New post. Pick recipients, enter numbers or explicitly choose All contacts. Write up to 700 characters or attach a photo or video. Review the audience before publishing. Status posts are listed separately from the message queue.",
  ],
  [
    "repeat",
    "Repeat a post",
    "In Delivery, choose a repeat interval and the total number of sends per recipient. For a weekly post, select the weekdays. You can add extra times and preview the dates before scheduling. Each occurrence has its own queue entry.",
  ],
  [
    "delivery",
    "Review deliveries",
    "Open Queue for messages or Status for updates. Select a pending entry to edit the message and time, send the saved version now or cancel it. Open History for receipts and replies. If delivery is unknown, check WhatsApp before sending again.",
  ],
  [
    "consent",
    "Manage opt-outs",
    "Only message people who have agreed to hear from you. A STOP reply opts that number out and cancels pending messages. You can also edit the contact to opt them out manually.",
  ],
];
const questions = [
  [
    "Do I need a new number?",
    "No. Link your existing WhatsApp number by scanning a QR code from Linked devices on your phone.",
  ],
  [
    "Can I change a scheduled message?",
    "Yes. In Queue, select a pending message to edit its text or delivery time. You can also send it immediately or cancel it.",
  ],
  [
    "Can I schedule a post more than once?",
    "Yes. Choose daily, weekdays, weekly or monthly in the composer. Preview the dates before scheduling.",
  ],
  [
    "What happens if my number disconnects?",
    "Deliveries pause for that number. Reconnect it under Numbers and check the queue for overdue messages.",
  ],
];
function Site({ children }: { children: ReactNode }) {
  const [open, set] = useState(false);
  function dropdown(name: string, links: string[][]) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            className="h-auto justify-start gap-1 px-0 text-[15px] hover:bg-transparent dark:hover:bg-transparent"
          >
            {name}
            <ChevronDown className="size-3.5 text-muted-foreground" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-48">
          {links.map(([url, text]) => (
            <DropdownMenuItem asChild key={url}>
              <a href={url} onClick={() => set(false)}>
                {text}
              </a>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }
  const links = (
    <>
      {dropdown(
        "Product",
        products.map((p) => ["/docs#" + p.id, p.label]),
      )}
      {dropdown("How it works", [
        ["/docs#connect", "Link a number"],
        ["/docs#repeat", "Recurring posts"],
        ["/docs#consent", "Opt-outs"],
      ])}
      <Link to="/docs">Docs</Link>
      <Link to="/pricing">Pricing</Link>
      <a href="/#faq">FAQ</a>
    </>
  );
  return (
    <div className="site">
      <header className="mast">
        <nav className="wrap">
          <Brand />
          <div className="siteLinks">{links}</div>
          <div className="inlineItems">
            <Button asChild variant="outline">
              <Link to="/login" className="btn">
                Log in
              </Link>
            </Button>
            <Button asChild>
              <Link to="/signup" className="btn primary">
                Sign up
              </Link>
            </Button>
            <Sheet open={open} onOpenChange={set}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon-sm" className="menu" aria-label="Menu">
                  <Menu />
                </Button>
              </SheetTrigger>
              <SheetContent className="gap-5 p-6">
                <SheetTitle>Menu</SheetTitle>
                <nav
                  className="flex flex-col items-start gap-5"
                  onClick={(e) => {
                    if ((e.target as Element).closest("a")) set(false);
                  }}
                >
                  {links}
                </nav>
              </SheetContent>
            </Sheet>
          </div>
        </nav>
      </header>
      {children}
      <footer>
        <div className="wrap row">
          <Brand />
          <small>© {new Date().getFullYear()} PaceSend</small>
          <div className="inlineItems">
            <Link to="/docs">Docs</Link>
            <Link to="/pricing">Pricing</Link>
            <Link to="/login">Log in</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
function FAQ() {
  return (
    <section className="faq" id="faq">
      <h2>Frequently asked questions</h2>
      <Accordion type="multiple">
        {questions.map(([q, a]) => (
          <AccordionItem key={q} value={q}>
            <AccordionTrigger className="py-5 text-[17px] font-normal">{q}</AccordionTrigger>
            <AccordionContent>
              <p>{a}</p>
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </section>
  );
}
export function Home() {
  return (
    <Site>
      <main className="wrap">
        <section className="hero">
          <a href="/docs#connect" className="eyebrow">
            <Layers />
            Works with your existing number
          </a>
          <h1>
            Schedule messages, group updates
            <br className="wide" /> and Status posts on <a href="/docs#connect">WhatsApp</a>.
          </h1>
          <div className="inlineItems">
            <Button asChild>
              <Link to="/signup" className="btn primary">
                Get started
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/docs" className="btn">
                Read the docs
              </Link>
            </Button>
          </div>
        </section>
        <section aria-label="Product" className="features">
          {products.map(({ label, id, desc, icon: Icon }) => (
            <a key={id} href={"/docs#" + id}>
              <Icon />
              <p>
                <strong>{label}.</strong> {desc}
              </p>
              <span>
                Learn more <ArrowRight />
              </span>
            </a>
          ))}
        </section>
        <FAQ />
      </main>
    </Site>
  );
}
export function Docs() {
  return (
    <Site>
      <main className="wrap docs">
        <nav>
          <strong>Documentation</strong>
          {guidance.map(([id, title]) => (
            <a key={id} href={"#" + id}>
              {title}
            </a>
          ))}
        </nav>
        <article>
          <h1>Using PaceSend</h1>
          {guidance.map(([id, title, body]) => (
            <section key={id} id={id}>
              <h2>{title}</h2>
              <p>{body}</p>
            </section>
          ))}
          <Button asChild>
            <Link className="btn primary" to="/signup">
              Get started
            </Link>
          </Button>
        </article>
      </main>
    </Site>
  );
}
export function Plans({
  plans,
  current,
  choose,
  disabled,
}: {
  plans: Plan[];
  current?: string;
  choose?: (p: Plan) => void;
  disabled?: boolean;
}) {
  return (
    <div className="plans">
      {plans.map((p) => (
        <Card key={p.code} className="rounded-none border-0 bg-transparent shadow-none">
          <h3>{p.name}</h3>
          <p>{p.description}</p>
          <div className="price">
            {money(p.priceMinor, p.currency)} <small>/ month</small>
          </div>
          {choose ? (
            <Button variant="outline" disabled={disabled || p.code === current} onClick={() => choose(p)}>
              {p.code === current ? "Current plan" : "Choose " + p.name}
            </Button>
          ) : (
            <Button asChild className="btn" variant={p.code === "free" ? "default" : "outline"}>
              <a href={"/signup?plan=" + p.code}>{p.priceMinor ? "Choose " + p.name : "Get started"}</a>
            </Button>
          )}
          <ul>
            {p.features.map((f) => (
              <li key={f}>
                <Check />
                {f}
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </div>
  );
}
export function Pricing() {
  const q = useResource<{ plans: Plan[] }>("/plans");
  return (
    <Site>
      <main className="wrap pricing">
        <h1>Pricing</h1>
        {q.data ? (
          <Plans plans={q.data.plans} />
        ) : q.error ? (
          <Problem error={q.error} retry={q.refetch} />
        ) : (
          <Loading />
        )}
        <FAQ />
      </main>
    </Site>
  );
}

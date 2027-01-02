import { useEffect, useState, useRef, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Check,
  CheckCheck,
  CircleDashed,
  Menu,
  MessageCircle,
  Plus,
  Users,
  X,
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
  const [open, set] = useState(false),
    [menu, toggle] = useState("");
  const mast = useRef<HTMLElement>(null);
  useEffect(() => {
    function close(e: Event) {
      if (!mast.current?.contains(e.target as Node)) {
        set(false);
        toggle("");
      }
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        set(false);
        toggle("");
      }
    }
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  function dropdown(name: string, links: string[][]) {
    return (
      <div className="dropdown">
        <button onClick={() => toggle(menu === name ? "" : name)} aria-expanded={menu === name}>
          {name}
          <ChevronDown />
        </button>
        {menu === name && (
          <div>
            {links.map(([url, text]) => (
              <a href={url} key={url}>
                {text}
              </a>
            ))}
          </div>
        )}
      </div>
    );
  }
  return (
    <div className="site">
      <header className="mast" ref={mast}>
        <nav className="wrap">
          <Brand />
          <div
            className={"siteLinks " + (open ? "open" : "")}
            onClick={(e) => {
              if ((e.target as Element).closest("a")) {
                set(false);
                toggle("");
              }
            }}
          >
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
          </div>
          <div className="flex">
            <Link to="/login" className="btn">
              Log in
            </Link>
            <Link to="/signup" className="btn primary">
              Sign up
            </Link>
            <button className="menu icon" aria-label="Menu" aria-expanded={open} onClick={() => set(!open)}>
              {open ? <X /> : <Menu />}
            </button>
          </div>
        </nav>
      </header>
      {children}
      <footer>
        <div className="wrap row">
          <Brand />
          <small>© {new Date().getFullYear()} PaceSend</small>
          <div className="flex">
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
      <div>
        {questions.map(([q, a]) => (
          <details key={q}>
            <summary>
              {q}
              <Plus />
            </summary>
            <p>{a}</p>
          </details>
        ))}
      </div>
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
          <div className="flex">
            <Link to="/signup" className="btn primary">
              Get started
            </Link>
            <Link to="/docs" className="btn">
              Read the docs
            </Link>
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
          <Link className="btn primary" to="/signup">
            Get started
          </Link>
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
        <article key={p.code}>
          <h3>{p.name}</h3>
          <p>{p.description}</p>
          <div className="price">
            {money(p.priceMinor, p.currency)} <small>/ month</small>
          </div>
          {choose ? (
            <button disabled={disabled || p.code === current} onClick={() => choose(p)}>
              {p.code === current ? "Current plan" : "Choose " + p.name}
            </button>
          ) : (
            <a className={"btn " + (p.code === "free" ? "primary" : "")} href={"/signup?plan=" + p.code}>
              {p.priceMinor ? "Choose " + p.name : "Get started"}
            </a>
          )}
          <ul>
            {p.features.map((f) => (
              <li key={f}>
                <Check />
                {f}
              </li>
            ))}
          </ul>
        </article>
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

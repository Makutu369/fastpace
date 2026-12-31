import * as React from "react";
import {
  Link,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  isRouteErrorResponse,
  useNavigate,
  useRouteError,
} from "react-router";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "./app.css";
import { ToastProvider } from "./components/Toast";
import { Logo } from "./components/Logo";
import { buttonClasses } from "./components/ui";

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <head>
        <meta charSet="utf-8" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content"
        />
        <meta name="theme-color" content="#0e0e0e" />
        <meta name="color-scheme" content="dark light" />
        <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,400..700;1,9..40,400..700&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap"
          rel="stylesheet"
        />
        <Meta />
        <Links />
      </head>
      <body className="min-h-screen bg-paper text-ink antialiased">
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <Outlet />
    </ToastProvider>
  );
}

export function ErrorBoundary() {
  const error = useRouteError();
  const navigate = useNavigate();
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  const title = notFound ? "We couldn't find that page" : "Something went wrong";
  const detail = notFound
    ? "The link may be old or mistyped. Head back home to pick up where you left off."
    : "An unexpected error interrupted this page. Try again — your scheduled messages keep running.";

  React.useEffect(() => {
    if (!notFound) console.error("Route error", error);
  }, [error, notFound]);

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-paper px-6 py-16">
      <div className="relative w-full max-w-md text-center">
        <Logo className="justify-center" />
        <h1 className="mt-8 font-display text-4xl font-bold leading-tight tracking-[-0.03em] text-ink">{title}</h1>
        <p className="mt-3 text-[17px] leading-relaxed text-ink-soft">{detail}</p>
        <div className="mt-7 flex flex-wrap justify-center gap-2.5">
          <Link to="/" className={buttonClasses({ variant: "primary" })}>
            Go to homepage
          </Link>
          <button type="button" className={buttonClasses({ variant: "secondary" })} onClick={() => navigate(0)}>
            Reload page
          </button>
        </div>
      </div>
    </main>
  );
}

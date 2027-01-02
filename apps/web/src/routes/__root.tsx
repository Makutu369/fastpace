import { Button } from "@/components/ui/button";
import { HeadContent, Scripts, createRootRoute, Outlet } from "@tanstack/react-router";
import { QueryClientProvider, QueryClient } from "@tanstack/react-query";
import { useState } from "react";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "../style.css";
import "../work.css";
import { Brand } from "../brand";
export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "PaceSend · WhatsApp scheduling" },
      {
        name: "description",
        content: "Plan messages, group updates and Status posts on your own WhatsApp number.",
      },
    ],
    links: [{ rel: "icon", href: "/icon.svg" }],
  }),
  shellComponent: ({ children }) => (
    <html lang="en" className="dark">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  ),
  component: Root,
  notFoundComponent: () => (
    <main className="center">
      <Brand />
      <h1>Page not found</h1>
      <Button asChild>
        <a href="/" className="btn primary">
          Back to home
        </a>
      </Button>
    </main>
  ),
  errorComponent: ({ reset }) => (
    <main className="center">
      <Brand />
      <h2>This page couldn’t load.</h2>
      <Button variant="outline" onClick={reset}>
        Try again
      </Button>
      <a href="/">Home</a>
    </main>
  ),
});
function Root() {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 15000 } } }),
  );
  return (
    <QueryClientProvider client={client}>
      <Outlet />
    </QueryClientProvider>
  );
}

// Keep both clients on the same transport, auth cookie and workspace contract during migration.
export * from "../../dashboard/app/lib/types";
export * from "../../dashboard/app/lib/api";
export * from "../../dashboard/app/lib/auth";
export * from "../../dashboard/app/lib/format";
export * from "../../dashboard/app/lib/datetime";
import { api } from "../../dashboard/app/lib/api";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
export function useResource<T>(path: string, enabled = true, refresh?: number) {
  return useQuery({
    queryKey: [path],
    enabled: enabled && typeof window !== "undefined",
    queryFn: ({ signal }) => api<T>(path, { signal }),
    refetchInterval: refresh,
  });
}
export function useSearchText(input: string) {
  const [value, set] = useState(input);
  useEffect(() => {
    const id = setTimeout(() => set(input.trim()), 260);
    return () => clearTimeout(id);
  }, [input]);
  return value;
}
export const param = (name: string) =>
  typeof window === "undefined" ? "" : new URLSearchParams(location.search).get(name) || "";

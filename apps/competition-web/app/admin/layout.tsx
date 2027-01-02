import type { Metadata } from "next";

export const metadata: Metadata = { title: "Platform admin" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}

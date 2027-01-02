import type { Metadata } from "next";

export const metadata: Metadata = { title: "My fixtures" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}

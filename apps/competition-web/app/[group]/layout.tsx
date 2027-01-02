import type { Metadata } from "next";

// The template again, for the event pages: a plain title here would drop it.
export const metadata: Metadata = {
  title: { default: "Event", template: "%s · Enigmic League" },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}

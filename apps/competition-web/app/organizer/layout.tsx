import type { Metadata } from "next";

// The template again, for Create event: a plain title here would drop it.
export const metadata: Metadata = {
  title: { default: "Organizer board", template: "%s · Enigmic League" },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}

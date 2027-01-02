import type { Metadata } from "next";
import { BigScreen } from "../../../../components/big-screen";

// No event name here: a private event is named only by what the visitor may load.
export const metadata: Metadata = { title: "Big screen" };

export default async function ScreenRoute({
  params,
}: {
  params: Promise<{ group: string; season: string }>;
}) {
  const { group, season } = await params;
  return <BigScreen groupSlug={group.toLowerCase()} seasonSlug={season.toLowerCase()} />;
}

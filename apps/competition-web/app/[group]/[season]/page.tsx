import type { Metadata } from "next";
import { Suspense } from "react";
import { EventPage } from "../../../components/event-page";
import { EventSkeleton } from "../../../components/skeleton";
import { apiFetch } from "../../../lib/api";
import { serverAuthToken } from "../../../lib/server-token";
import type { EventPageData } from "../../../lib/types";

type Params = Promise<{ group: string; season: string }>;

/**
 * The browser tab, and link previews (WhatsApp, Discord…) for public events. A
 * private event is named only to someone signed in who may see it.
 */
export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const { group, season } = await params;
  try {
    const page = await apiFetch<EventPageData>(
      `/v1/public/events/by-slug/${encodeURIComponent(group)}/${encodeURIComponent(season)}`,
      { token: await serverAuthToken() },
    );
    const title = `${page.event.name} · ${page.group.name}`;
    const description =
      page.group.description ??
      `Standings, fixtures and results for ${page.event.name} (${page.group.name}).`;
    const image = page.event.coverUrl ?? page.event.logoUrl;
    return {
      title: { absolute: title },
      description,
      openGraph: { title, description, ...(image ? { images: [image] } : {}) },
    };
  } catch {
    return { title: "Event" };
  }
}

export default async function EventRoute({ params }: { params: Params }) {
  const { group, season } = await params;
  return (
    <Suspense fallback={<EventSkeleton />}>
      <EventPage groupSlug={group.toLowerCase()} seasonSlug={season.toLowerCase()} />
    </Suspense>
  );
}

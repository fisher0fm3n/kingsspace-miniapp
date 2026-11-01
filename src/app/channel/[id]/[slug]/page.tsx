import { redirect } from "next/navigation";

// Channel links shared from the website carry a slug after the id
// (/channel/2126/healing-streams). The id alone identifies the channel.
export default async function ChannelSlugRedirect({
  params,
}: {
  params: Promise<{ id: string; slug: string }>;
}) {
  const { id } = await params;
  redirect(`/channel/${encodeURIComponent(id)}`);
}

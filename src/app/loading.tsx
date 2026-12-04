import { Spinner } from "@/components/Skeletons";

/**
 * Root loading boundary. Every content route (/watch/[id], /channel/[id],
 * /playlist/…) is dynamic, so opening one needs a server round trip. With a
 * loading boundary the router can prefetch this state for each visible link
 * and show it the instant one is tapped, instead of leaving the old screen up
 * — looking unresponsive — until the server answers.
 */
export default function Loading() {
  return (
    <div className="flex justify-center pt-24" aria-busy="true">
      <Spinner size={28} />
    </div>
  );
}

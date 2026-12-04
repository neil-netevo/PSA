import { base44 } from "@/api/base44Client";
import { normaliseW3w } from "@/lib/what3words";

/**
 * A client's what3words address as "///word.word.word". Double-click opens it on a map: Google Maps
 * when the server can turn the words into a position (what3words API plan), else the what3words map
 * (its Navigate button hands off to Google Maps for directions).
 */
export function openW3w(client) {
  const words = normaliseW3w(client?.what3words);
  if (!words) return;
  const lat = Number(client.what3words_lat), lng = Number(client.what3words_lng);
  // A saved position for these words (what3words API plan, or added by hand): straight to Google Maps.
  if (client.what3words_for === words && Number.isFinite(lat) && Number.isFinite(lng) && (lat || lng)) {
    window.open(`https://www.google.com/maps/search/?api=1&query=${lat},${lng}`, "_blank", "noopener");
    return;
  }
  // Otherwise the what3words map, opened directly on the square.
  window.open(`https://what3words.com/${encodeURIComponent(words)}`, "_blank", "noopener");
  // Ask the server to look the position up for next time (only works on a what3words plan that allows it).
  base44.functions.invoke("what3words", { client_id: client.id }).catch(() => {});
}

export default function What3WordsLink({ client, className = "" }) {
  const words = normaliseW3w(client?.what3words);
  if (!words) return null;
  return (
    <span
      className={`cursor-pointer underline decoration-dotted hover:text-blue-500 break-all ${className}`}
      title="Double-click to open on the map for directions"
      onDoubleClick={() => openW3w(client)}
    ><span className="text-red-600 font-semibold no-underline">///</span>{words}</span>
  );
}

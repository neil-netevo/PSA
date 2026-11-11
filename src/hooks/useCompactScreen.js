import { useEffect, useState } from "react";

// True on phones and other small screens (narrow, or short like a phone in landscape),
// where pages should hide their toolbars behind a toggle to leave room for the content.
export const COMPACT_QUERY = "(max-width: 900px), (max-height: 520px)";

export function useCompactScreen() {
  const [on, setOn] = useState(() => window.matchMedia(COMPACT_QUERY).matches);
  useEffect(() => {
    const mq = window.matchMedia(COMPACT_QUERY);
    const fn = () => setOn(mq.matches);
    mq.addEventListener("change", fn);
    return () => mq.removeEventListener("change", fn);
  }, []);
  return on;
}

import { useState, useEffect } from "react";
import { chatStore } from "@/lib/chatStore";

// Renders a slot div in the sidebar when chat is docked.
// InternalChat uses a React Portal to render its UI into this div.
export default function DockedChatSlot() {
  const [docked, setDocked] = useState(chatStore.isDocked());

  useEffect(() => {
    return chatStore.subscribe(setDocked);
  }, []);

  if (!docked) return null;

  return (
    <div
      id="chat-dock-target"
      className="border-t border-border flex flex-col"
      style={{ height: 320, flexShrink: 0 }}
    />
  );
}
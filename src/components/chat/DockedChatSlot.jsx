import { useState, useEffect } from "react";
import { chatStore } from "@/lib/chatStore";

export default function DockedChatSlot() {
  const [state, setState] = useState({ docked: chatStore.isDocked(), minimised: chatStore.isMinimised() });

  useEffect(() => {
    return chatStore.subscribe(setState);
  }, []);

  if (!state.docked) return null;

  return (
    <div
      id="chat-dock-target"
      className="border-t border-border flex flex-col overflow-hidden"
      style={{ height: state.minimised ? 40 : 320, flexShrink: 0, transition: "height 0.2s ease" }}
    />
  );
}
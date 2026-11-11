import { useCompactScreen } from "@/hooks/useCompactScreen";
import { useState, useEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import { base44 } from "@/api/base44Client";
import { MessageSquare, Minus, Send, GripHorizontal, Users, Pin, PinOff } from "lucide-react";
import { chatStore } from "@/lib/chatStore";

const DEFAULT_COLOR = "#3b82f6";
const DOCK_THRESHOLD = 80; // px from left edge to trigger dock

function getInitials(name, email) {
  if (name) return name.split(" ").map(p => p[0]).join("").toUpperCase().slice(0, 2);
  return (email || "?")[0].toUpperCase();
}

function Avatar({ name, email, color, size = 7 }) {
  return (
    <div
      className={`h-${size} w-${size} rounded-full flex items-center justify-center text-white text-xs font-bold flex-shrink-0`}
      style={{ backgroundColor: color || DEFAULT_COLOR }}
    >
      {getInitials(name, email)}
    </div>
  );
}

export default function InternalChat({ currentUser, chatPermission }) {
  const compact = useCompactScreen();
  const [allMessages, setAllMessages] = useState([]);
  const [input, setInput] = useState("");
  const [minimised, setMinimised] = useState(true);
  const [pinned, setPinned] = useState(() => localStorage.getItem("chatPinned") === "true");
  const [docked, setDockedState] = useState(() => localStorage.getItem("chatDocked") === "true");
  const [unread, setUnread] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [myColor, setMyColor] = useState(() => localStorage.getItem("chatColor") || DEFAULT_COLOR);
  const [users, setUsers] = useState([]);
  const [selectedChannel, setSelectedChannel] = useState("general");
  const [flashingSender, setFlashingSender] = useState(null);
  const [flashOn, setFlashOn] = useState(false);
  const [dockTarget, setDockTarget] = useState(null);

  const floatRef = useRef(null);
  const prevCountRef = useRef(0);
  const dragMovedRef = useRef(false);
  const flashIntervalRef = useRef(null);
  const dragStartDockedRef = useRef(false);

  // Read saved position synchronously so we can set it as the initial inline style,
  // avoiding the flash/jump from default → saved position.
  const initialFloatStyle = (() => {
    if (typeof window === "undefined") return {};
    const saved = localStorage.getItem("chatPosition");
    if (saved) {
      try {
        const { left, top } = JSON.parse(saved);
        if (left && top) return { left, top, bottom: "auto", right: "auto" };
      } catch {}
    }
    return { bottom: 24, left: 24 };
  })();

  const setDocked = (val) => {
    setDockedState(val);
    chatStore.setDocked(val);
    localStorage.setItem("chatDocked", val ? "true" : "false");
  };

  // Sync minimised state to chatStore for DockedChatSlot sizing
  useEffect(() => {
    chatStore.setMinimised(minimised);
  }, [minimised]);

  // Sync initial docked state to chatStore on mount
  useEffect(() => {
    chatStore.setDocked(docked);
  }, []);

  // Restore saved floating position on mount (prefer backend)
  useEffect(() => {
    const restorePosition = async () => {
      if (!floatRef.current) return;
      if (currentUser?.email) {
        try {
          const perms = await base44.entities.UserPermission.filter({ user_email: currentUser.email });
          if (perms[0]?.chat_position) {
            const { left, top } = JSON.parse(perms[0].chat_position);
            if (left) floatRef.current.style.left = left;
            if (top) floatRef.current.style.top = top;
            floatRef.current.style.bottom = "auto";
            floatRef.current.style.right = "auto";
            localStorage.setItem("chatPosition", perms[0].chat_position);
            return;
          }
        } catch {}
      }
      // Fall back to localStorage if no backend data
      const saved = localStorage.getItem("chatPosition");
      if (saved) {
        try {
          const { left, top } = JSON.parse(saved);
          if (left) floatRef.current.style.left = left;
          if (top) floatRef.current.style.top = top;
          floatRef.current.style.bottom = "auto";
          floatRef.current.style.right = "auto";
        } catch {}
      }
    };
    restorePosition();
  }, [currentUser?.email]);

  // Poll for dock target DOM node
  useEffect(() => {
    if (!docked) { setDockTarget(null); return; }
    const find = () => {
      const el = document.getElementById("chat-dock-target");
      if (el) { setDockTarget(el); return true; }
      return false;
    };
    if (!find()) {
      const t = setInterval(() => { if (find()) clearInterval(t); }, 50);
      return () => clearInterval(t);
    }
  }, [docked]);

  // Persist pin
  useEffect(() => { localStorage.setItem("chatPinned", pinned); }, [pinned]);

  // Click-away to close (only when open, not pinned, not docked)
  useEffect(() => {
    if (minimised || pinned || docked) return;
    const handler = (e) => {
      if (floatRef.current && !floatRef.current.contains(e.target)) {
        setMinimised(true);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [minimised, pinned, docked]);

  // Heartbeat last_seen + sync chat color & position from backend
  useEffect(() => {
    if (!currentUser?.email) return;
    const heartbeat = async () => {
      try {
        const perms = await base44.entities.UserPermission.filter({ user_email: currentUser.email });
        if (perms[0]) {
          if (perms[0].chat_color) {
            setMyColor(perms[0].chat_color);
            localStorage.setItem("chatColor", perms[0].chat_color);
          }
          // Sync latest position from backend to all devices
          if (perms[0].chat_position && !docked && floatRef.current) {
            try {
              const { left, top } = JSON.parse(perms[0].chat_position);
              if (left) floatRef.current.style.left = left;
              if (top) floatRef.current.style.top = top;
              floatRef.current.style.bottom = "auto";
              floatRef.current.style.right = "auto";
              localStorage.setItem("chatPosition", perms[0].chat_position);
            } catch {}
          }
          await base44.entities.UserPermission.update(perms[0].id, { last_seen: new Date().toISOString() });
        }
      } catch {}
    };
    heartbeat();
    const interval = setInterval(heartbeat, 60000);
    return () => clearInterval(interval);
  }, [currentUser?.email, docked]);

  // Sync chat color to backend whenever it changes
  useEffect(() => {
    if (!currentUser?.email || myColor === DEFAULT_COLOR && !localStorage.getItem("chatColor")) return;
    const syncColor = async () => {
      try {
        const perms = await base44.entities.UserPermission.filter({ user_email: currentUser.email });
        if (perms[0]) {
          await base44.entities.UserPermission.update(perms[0].id, { chat_color: myColor });
        }
      } catch {}
    };
    const timer = setTimeout(syncColor, 500); // Debounce rapid changes
    return () => clearTimeout(timer);
  }, [myColor, currentUser?.email]);

  // Load live users (seen in last 5 min)
  const loadUsers = useCallback(async () => {
    if (!currentUser?.email) return;
    try {
      const perms = await base44.entities.UserPermission.list();
      const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000);
      const seen = new Set();
      const others = perms
        .filter(p => p.user_email !== currentUser.email && p.chat_enabled !== false)
        .filter(p => p.last_seen && new Date(p.last_seen) > fiveMinAgo)
        .filter(p => { if (seen.has(p.user_email)) return false; seen.add(p.user_email); return true; })
        .map(p => ({ email: p.user_email, color: p.chat_color || DEFAULT_COLOR, name: p.user_email.split("@")[0] }));
      setUsers(others);
    } catch {}
  }, [currentUser?.email]);

  useEffect(() => {
    loadUsers();
    const interval = setInterval(loadUsers, 60000);
    return () => clearInterval(interval);
  }, [loadUsers]);

  const startFlash = (sender) => {
    setFlashingSender(sender);
    setFlashOn(true);
    if (flashIntervalRef.current) clearInterval(flashIntervalRef.current);
    flashIntervalRef.current = setInterval(() => setFlashOn(v => !v), 700);
    setTimeout(() => {
      if (flashIntervalRef.current) clearInterval(flashIntervalRef.current);
      setFlashingSender(null);
      setFlashOn(false);
    }, 8000);
  };

  const loadMessages = useCallback(async () => {
    try {
      const data = await base44.entities.ChatMessage.list("-created_date", 200);
      const sorted = [...data].reverse();
      setAllMessages(sorted);
      if (minimised && sorted.length > prevCountRef.current) {
        const newMsgs = sorted.slice(prevCountRef.current);
        const incomingMsg = [...newMsgs].reverse().find(m => m.sender_email !== currentUser?.email);
        if (incomingMsg) {
          startFlash({ name: incomingMsg.sender_name || incomingMsg.sender_email?.split("@")[0], color: incomingMsg.sender_color || DEFAULT_COLOR });
        }
        setUnread(u => u + (sorted.length - prevCountRef.current));
      }
      prevCountRef.current = sorted.length;
    } catch {}
  }, [minimised, currentUser?.email]);

  useEffect(() => {
    loadMessages();
    const unsub = base44.entities.ChatMessage.subscribe(loadMessages);
    return () => unsub();
  }, [loadMessages]);

  useEffect(() => {
    if (!minimised) {
      setUnread(0);
      setFlashingSender(null);
      setFlashOn(false);
      if (flashIntervalRef.current) clearInterval(flashIntervalRef.current);
    }
  }, [minimised]);

  // Scroll to bottom whenever messages change or chat opens
  useEffect(() => {
    if (!minimised) {
      setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
    }
  }, [minimised, selectedChannel, allMessages]);

  const messagesEndRef = useRef(null);

  const getChannelMessages = (channel) => {
    if (channel === "general") return allMessages.filter(m => !m.channel || m.channel === "general");
    const otherEmail = channel.replace("dm:", "");
    return allMessages.filter(m =>
      m.channel === `dm:${currentUser?.email}:${otherEmail}` ||
      m.channel === `dm:${otherEmail}:${currentUser?.email}`
    );
  };

  const messages = getChannelMessages(selectedChannel);

  const dmUnreadCount = (email) =>
    allMessages.filter(m => m.channel === `dm:${email}:${currentUser?.email}` && !m.is_read).length;

  const sendMessage = async () => {
    const text = input.trim();
    if (!text || !currentUser) return;
    setInput("");
    let channel = "general";
    if (selectedChannel !== "general") {
      const otherEmail = selectedChannel.replace("dm:", "");
      channel = `dm:${currentUser.email}:${otherEmail}`;
    }
    await base44.entities.ChatMessage.create({
      sender_email: currentUser.email,
      sender_name: currentUser.full_name || currentUser.email.split("@")[0],
      sender_color: myColor,
      message: text,
      channel,
    });
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); }
  };

  // --- Drag logic ---
  const onMouseDown = (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    dragMovedRef.current = false;
    dragStartDockedRef.current = docked;

    if (!docked && floatRef.current) {
      const rect = floatRef.current.getBoundingClientRect();
      setDragOffset({ x: e.clientX - rect.left, y: e.clientY - rect.top });
    } else {
      // Docked: offset from cursor to approximate position
      setDragOffset({ x: 240, y: 20 });
    }
    setDragging(true);
  };

  useEffect(() => {
    if (!dragging) return;

    const onMove = (e) => {
      dragMovedRef.current = true;

      // If dragging while docked, undock and make floating at cursor
      if (dragStartDockedRef.current) {
        dragStartDockedRef.current = false;
        setDocked(false);
        setMinimised(false);
        if (floatRef.current) {
          floatRef.current.style.left = Math.max(0, e.clientX - dragOffset.x) + "px";
          floatRef.current.style.top = Math.max(0, e.clientY - dragOffset.y) + "px";
          floatRef.current.style.bottom = "auto";
          floatRef.current.style.right = "auto";
        }
        return;
      }

      if (!floatRef.current) return;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const rect = floatRef.current.getBoundingClientRect();
      const w = rect?.width || 480;
      const h = rect?.height || 48;
      const newX = Math.max(0, Math.min(vw - w, e.clientX - dragOffset.x));
      const newY = Math.max(0, Math.min(vh - h, e.clientY - dragOffset.y));
      floatRef.current.style.left = newX + "px";
      floatRef.current.style.top = newY + "px";
      floatRef.current.style.bottom = "auto";
      floatRef.current.style.right = "auto";
    };

    const onUp = (e) => {
      setDragging(false);
      // Drop near left edge → dock
      if (dragMovedRef.current && !dragStartDockedRef.current && e.clientX < DOCK_THRESHOLD) {
        setDocked(true);
        setMinimised(false);
        localStorage.removeItem("chatPosition");
        if (floatRef.current) {
          floatRef.current.style.left = "";
          floatRef.current.style.top = "";
          floatRef.current.style.bottom = "";
          floatRef.current.style.right = "";
        }
        // Clear backend position on dock
        if (currentUser?.email) {
          base44.entities.UserPermission.filter({ user_email: currentUser.email }).then(perms => {
            if (perms[0]) base44.entities.UserPermission.update(perms[0].id, { chat_position: null });
          }).catch(() => {});
        }
      } else if (dragMovedRef.current && floatRef.current) {
        // Save floating position locally and to backend
        const posData = JSON.stringify({
          left: floatRef.current.style.left,
          top: floatRef.current.style.top,
        });
        localStorage.setItem("chatPosition", posData);
        if (currentUser?.email) {
          base44.entities.UserPermission.filter({ user_email: currentUser.email }).then(perms => {
            if (perms[0]) base44.entities.UserPermission.update(perms[0].id, { chat_position: posData });
          }).catch(() => {});
        }
      }
    };

    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => { window.removeEventListener("mousemove", onMove); window.removeEventListener("mouseup", onUp); };
  }, [dragging, dragOffset]);

  if (!chatPermission) return null;

  const isGeneral = selectedChannel === "general";
  const dmEmail = isGeneral ? null : selectedChannel.replace("dm:", "");
  const dmUser = users.find(u => u.email === dmEmail);
  const channelLabel = isGeneral ? "Team Chat" : `@ ${dmEmail?.split("@")[0]}`;

  const chatHeader = (
    <div
      className="flex items-center gap-1.5 px-2.5 py-2 cursor-grab active:cursor-grabbing flex-shrink-0 border-b border-border"
      style={{ backgroundColor: myColor }}
      onMouseDown={onMouseDown}
    >
      <GripHorizontal className="h-3 w-3 text-white opacity-60" />
      <MessageSquare className="h-3 w-3 text-white" />
      <span className="text-white text-[11px] font-semibold flex-1 truncate">Chat</span>
      <button
        onMouseDown={e => e.stopPropagation()}
        onClick={() => setPinned(v => !v)}
        className="text-white hover:opacity-70 p-0.5 rounded transition-opacity"
        title={pinned ? "Unpin (closes on click-away)" : "Pin open (stays open)"}
      >
        {pinned ? <Pin className="h-2.5 w-2.5" /> : <PinOff className="h-2.5 w-2.5 opacity-50" />}
      </button>
      <button
        onMouseDown={e => e.stopPropagation()}
        onClick={() => setMinimised(true)}
        className="text-white hover:opacity-70 p-0.5 rounded transition-opacity"
      >
        <Minus className="h-3 w-3" />
      </button>
    </div>
  );

  const channelList = (
    <div className="flex-shrink-0 border-b border-border bg-muted/40 px-2 py-1.5 space-y-1 max-h-20 overflow-y-auto">
      <button
        onClick={() => setSelectedChannel("general")}
        className={`w-full flex items-center gap-1.5 px-2 py-1.5 text-xs transition-colors text-left rounded ${isGeneral ? "bg-primary text-white font-semibold" : "text-muted-foreground hover:bg-card"}`}
      >
        <div className="h-5 w-5 rounded-full bg-primary/40 flex items-center justify-center flex-shrink-0">
          <Users className="h-2.5 w-2.5 text-primary" />
        </div>
        <span className="flex-1 truncate">Everyone</span>
      </button>

      {users.map(u => {
        const channel = `dm:${u.email}`;
        const active = selectedChannel === channel;
        const unreadCount = dmUnreadCount(u.email);
        return (
          <button
            key={u.email}
            onClick={() => setSelectedChannel(channel)}
            className={`w-full flex items-center gap-1.5 px-2 py-1.5 text-xs transition-colors text-left rounded ${active ? "font-semibold text-white" : "text-muted-foreground hover:bg-card"}`}
            style={active ? { backgroundColor: u.color } : {}}
          >
            <div className="relative flex-shrink-0">
              <Avatar name={u.name} email={u.email} color={u.color} size={5} />
              <span className="absolute -bottom-0.5 -right-0.5 h-1.5 w-1.5 rounded-full bg-green-500 border border-card" />
            </div>
            <span className="flex-1 truncate capitalize">{u.name}</span>
            {unreadCount > 0 && (
              <span className="text-[9px] font-bold rounded-full px-1 text-white flex-shrink-0" style={{ backgroundColor: u.color, minWidth: "14px" }}>
                {unreadCount}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );

  const messageArea = (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: 0, overflow: "hidden" }}>
      <div style={{ flex: 1, overflowY: "auto", padding: "8px", display: "flex", flexDirection: "column", gap: "8px", minHeight: 0 }}>
        {messages.length === 0 && (
          <p className="text-center text-[10px] text-muted-foreground mt-2">
            {isGeneral ? "No messages yet 👋" : `Start conversation 👋`}
          </p>
        )}
        {messages.map((msg) => {
          const isMe = msg.sender_email === currentUser?.email;
          return (
            <div key={msg.id} className={`flex gap-1 ${isMe ? "flex-row-reverse" : "flex-row"}`}>
              <Avatar name={msg.sender_name} email={msg.sender_email} color={msg.sender_color} size={4} />
              <div className={`max-w-[70%] flex flex-col gap-0.5 ${isMe ? "items-end" : "items-start"}`}>
                <span className="text-[8px] text-muted-foreground px-1 leading-tight">
                  {isMe ? "You" : msg.sender_name?.split(" ")[0] || msg.sender_email?.split("@")[0]}
                </span>
                <div className="px-2 py-1 rounded-lg text-[10px] leading-snug break-words text-white"
                  style={{ backgroundColor: msg.sender_color || DEFAULT_COLOR }}>
                  {msg.message}
                </div>
              </div>
            </div>
          );
        })}
        <div ref={messagesEndRef} />
      </div>

      <div className="flex items-center gap-1.5 p-2 border-t border-border bg-card flex-shrink-0">
        <input
          className="flex-1 bg-muted rounded-lg px-2 py-1.5 text-xs outline-none text-foreground placeholder:text-muted-foreground"
          placeholder="Message..."
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          autoFocus
        />
        <button
          onClick={sendMessage}
          disabled={!input.trim()}
          className="p-1.5 rounded-lg text-white disabled:opacity-40 transition-all hover:scale-105 active:scale-95 flex-shrink-0"
          style={{ backgroundColor: myColor }}
        >
          <Send className="h-3 w-3" />
        </button>
      </div>
    </div>
  );

  const floatingPanel = (
    <div className="bg-card border border-border rounded-xl shadow-2xl flex w-full h-full" style={{ overflow: "hidden", minHeight: 0 }}>
      {/* Sidebar: channel list for floating */}
      <div className="w-36 flex flex-col border-r border-border bg-muted/40 flex-shrink-0 overflow-y-auto">
        {chatHeader}
        <button
          onClick={() => setSelectedChannel("general")}
          className={`flex items-center gap-2 px-3 py-2.5 text-sm transition-colors text-left ${isGeneral ? "bg-card font-semibold text-foreground border-r-2" : "text-muted-foreground hover:bg-card hover:text-foreground"}`}
          style={isGeneral ? { borderRightColor: myColor } : {}}
        >
          <div className="h-6 w-6 rounded-full bg-primary/20 flex items-center justify-center flex-shrink-0">
            <Users className="h-3 w-3 text-primary" />
          </div>
          <span className="flex-1 truncate text-xs">Everyone</span>
        </button>

        {users.length > 0 && (
          <div className="px-3 py-1">
            <p className="text-[10px] text-muted-foreground uppercase tracking-wider font-semibold">Direct</p>
          </div>
        )}

        {users.map(u => {
          const channel = `dm:${u.email}`;
          const active = selectedChannel === channel;
          const unreadCount = dmUnreadCount(u.email);
          return (
            <button
              key={u.email}
              onClick={() => setSelectedChannel(channel)}
              className={`flex items-center gap-2 px-3 py-2.5 text-sm transition-colors text-left ${active ? "bg-card font-semibold text-foreground border-r-2" : "text-muted-foreground hover:bg-card hover:text-foreground"}`}
              style={active ? { borderRightColor: u.color } : {}}
            >
              <div className="relative flex-shrink-0">
                <Avatar name={u.name} email={u.email} color={u.color} size={6} />
                <span className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full bg-green-500 border border-card" />
              </div>
              <span className="flex-1 truncate text-xs capitalize">{u.name}</span>
              {unreadCount > 0 && (
                <span className="text-[10px] font-bold rounded-full px-1 py-0.5 text-white flex-shrink-0" style={{ backgroundColor: u.color }}>{unreadCount}</span>
              )}
            </button>
          );
        })}

        {users.length === 0 && (
          <p className="px-3 py-2 text-[10px] text-muted-foreground italic">No one else online</p>
        )}
      </div>

      {/* Full message area for floating */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0, minHeight: 0, overflow: "hidden", background: "var(--background)" }}>
        <div className="px-3 py-2.5 border-b border-border bg-card flex-shrink-0 flex items-center gap-2">
          {!isGeneral && dmUser ? (
            <div className="relative flex-shrink-0">
              <Avatar name={dmUser.name} email={dmUser.email} color={dmUser.color} size={6} />
              <span className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full bg-green-500 border border-card" />
            </div>
          ) : (
            <div className="h-6 w-6 rounded-full bg-primary/20 flex items-center justify-center flex-shrink-0">
              <Users className="h-3 w-3 text-primary" />
            </div>
          )}
          <span className="font-semibold text-sm text-foreground flex-1">{channelLabel}</span>
          {!isGeneral && <span className="text-xs text-green-500 font-medium">● online</span>}
        </div>

        <div style={{ flex: 1, overflowY: "auto", padding: "12px", display: "flex", flexDirection: "column", gap: "12px", minHeight: 0 }}>
          {messages.length === 0 && (
            <p className="text-center text-xs text-muted-foreground mt-6">
              {isGeneral ? "No messages yet. Say hello! 👋" : `Start a conversation 👋`}
            </p>
          )}
          {messages.map((msg) => {
            const isMe = msg.sender_email === currentUser?.email;
            return (
              <div key={msg.id} className={`flex gap-2 ${isMe ? "flex-row-reverse" : "flex-row"}`}>
                <Avatar name={msg.sender_name} email={msg.sender_email} color={msg.sender_color} size={6} />
                <div className={`max-w-[75%] flex flex-col gap-0.5 ${isMe ? "items-end" : "items-start"}`}>
                  <span className="text-[10px] text-muted-foreground px-1">
                    {isMe ? "You" : msg.sender_name || msg.sender_email?.split("@")[0]}
                  </span>
                  <div className="px-3 py-2 rounded-2xl text-sm leading-snug break-words text-white"
                    style={{ backgroundColor: msg.sender_color || DEFAULT_COLOR }}>
                    {msg.message}
                  </div>
                </div>
              </div>
            );
          })}
          <div ref={messagesEndRef} />
        </div>

        <div className="flex items-center gap-2 p-3 border-t border-border bg-card flex-shrink-0">
          <input
            className="flex-1 bg-muted rounded-xl px-3 py-2 text-sm outline-none text-foreground placeholder:text-muted-foreground"
            placeholder={isGeneral ? "Message everyone..." : `Message ${dmEmail?.split("@")[0]}...`}
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            autoFocus
          />
          <button
            onClick={sendMessage}
            disabled={!input.trim()}
            className="p-2 rounded-xl text-white disabled:opacity-40 transition-all hover:scale-105 active:scale-95"
            style={{ backgroundColor: myColor }}
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  // Render docked chat into the sidebar slot via portal
  if (docked && dockTarget) {
    if (minimised) {
      // Collapsed docked bar — stays in sidebar, drag to undock
      return createPortal(
        <button
          className="select-none w-full flex items-center gap-2 px-3 py-2.5 cursor-pointer transition-all"
          style={{
            backgroundColor: flashingSender ? (flashOn ? flashingSender.color : "#ffffff") : myColor,
            color: flashingSender && !flashOn ? flashingSender.color : "#ffffff",
            boxShadow: flashingSender && flashOn ? `0 0 12px 3px ${flashingSender.color}88` : undefined,
          }}
          onClick={() => setMinimised(false)}
        >
          <GripHorizontal className="h-3.5 w-3.5 opacity-60 flex-shrink-0" />
          <MessageSquare className="h-3.5 w-3.5 flex-shrink-0" />
          <span className="flex-1 text-left text-xs font-semibold truncate">
            {flashingSender ? `💬 ${flashingSender.name}` : "Team Chat"}
          </span>
          {unread > 0 && (
            <span className="text-[10px] font-bold rounded-full px-1.5 py-0.5 flex-shrink-0"
              style={{
                backgroundColor: flashingSender && !flashOn ? flashingSender.color : "#ffffff",
                color: flashingSender && !flashOn ? "#ffffff" : myColor,
              }}>
              {unread}
            </span>
          )}
        </button>,
        dockTarget
      );
    }

    return createPortal(
      <div className="select-none flex flex-col w-full h-full overflow-hidden">
        {chatHeader}
        {channelList}
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
          {messageArea}
        </div>
      </div>,
      dockTarget
    );
  }

  // Floating
  return (
    <div
      ref={floatRef}
      className="fixed z-[9999] select-none"
      style={{ ...initialFloatStyle, width: minimised ? (compact ? 48 : 220) : Math.min(480, window.innerWidth - 16), height: minimised ? "auto" : Math.min(460, window.innerHeight - 16) }}
    >
      {minimised ? (
        <button
          onMouseDown={onMouseDown}
          onClick={() => { if (!dragMovedRef.current) setMinimised(false); }}
          title="Team Chat"
          className={`flex items-center gap-2 shadow-xl text-white font-medium text-sm cursor-grab active:cursor-grabbing w-full transition-all duration-300 relative ${compact ? "justify-center h-12 rounded-full" : "px-4 py-3 rounded-2xl"}`}
          style={{
            backgroundColor: flashingSender ? (flashOn ? flashingSender.color : "#ffffff") : myColor,
            color: flashingSender && !flashOn ? flashingSender.color : "#ffffff",
            boxShadow: flashingSender && flashOn ? `0 0 18px 4px ${flashingSender.color}88` : undefined,
          }}
        >
          {!compact && <GripHorizontal className="h-4 w-4 opacity-60 flex-shrink-0" />}
          <MessageSquare className={`${compact ? "h-5 w-5" : "h-4 w-4"} flex-shrink-0`} />
          {!compact && <span className="flex-1 text-left">
            {flashingSender ? `💬 ${flashingSender.name}` : "Team Chat"}
          </span>}
          {unread > 0 && (
            <span className={`text-xs font-bold rounded-full px-2 py-0.5 ${compact ? "absolute -top-1 -right-1 px-1.5" : ""}`}
              style={{
                backgroundColor: flashingSender && !flashOn ? flashingSender.color : "#ffffff",
                color: flashingSender && !flashOn ? "#ffffff" : myColor,
              }}>
              {unread}
            </span>
          )}
        </button>
      ) : (
        <div style={{ width: 480, height: 460, position: "absolute", bottom: 0, left: 0, display: "flex", flexDirection: "column", overflow: "hidden" }}>
          {floatingPanel}
        </div>
      )}
    </div>
  );
}
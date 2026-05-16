import { useState, useEffect, useRef, useCallback } from "react";
import { base44 } from "@/api/base44Client";
import { MessageSquare, Minus, Send, GripHorizontal, Users, ChevronLeft } from "lucide-react";

const DEFAULT_COLOR = "#3b82f6";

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
  const [messages, setMessages] = useState([]);
  const [allMessages, setAllMessages] = useState([]);
  const [input, setInput] = useState("");
  const [minimised, setMinimised] = useState(true);
  const [unread, setUnread] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [myColor, setMyColor] = useState(DEFAULT_COLOR);
  const [users, setUsers] = useState([]); // other chat-enabled users
  const [selectedChannel, setSelectedChannel] = useState("general"); // "general" or "dm:{email}"
  const [showUserList, setShowUserList] = useState(false);
  const [flashingSender, setFlashingSender] = useState(null); // { name, color }
  const [flashOn, setFlashOn] = useState(false);

  const messagesEndRef = useRef(null);
  const panelRef = useRef(null);
  const prevCountRef = useRef(0);
  const dragMovedRef = useRef(false);
  const flashIntervalRef = useRef(null);

  // Load user's chat colour + heartbeat last_seen
  useEffect(() => {
    if (!currentUser?.email) return;
    let permId = null;

    const heartbeat = async () => {
      try {
        const perms = await base44.entities.UserPermission.filter({ user_email: currentUser.email });
        if (perms[0]) {
          permId = perms[0].id;
          if (!myColor || myColor === DEFAULT_COLOR) {
            if (perms[0].chat_color) setMyColor(perms[0].chat_color);
          }
          await base44.entities.UserPermission.update(permId, { last_seen: new Date().toISOString() });
        }
      } catch {}
    };

    heartbeat();
    const interval = setInterval(heartbeat, 60000);
    return () => clearInterval(interval);
  }, [currentUser?.email]);

  // Load all chat-enabled users who are live (seen in last 5 min), excluding self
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
        .map(p => ({ email: p.user_email, color: p.chat_color || DEFAULT_COLOR }));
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
    flashIntervalRef.current = setInterval(() => {
      setFlashOn(v => !v);
    }, 700);
    // Stop flashing after 8 seconds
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
        // Find last message not from me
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

  // Filter messages for current channel
  useEffect(() => {
    if (selectedChannel === "general") {
      setMessages(allMessages.filter(m => !m.channel || m.channel === "general"));
    } else {
      // DM: show messages between me and the other person
      const otherEmail = selectedChannel.replace("dm:", "");
      setMessages(allMessages.filter(m =>
        m.channel === `dm:${currentUser?.email}:${otherEmail}` ||
        m.channel === `dm:${otherEmail}:${currentUser?.email}`
      ));
    }
  }, [allMessages, selectedChannel, currentUser?.email]);

  useEffect(() => {
    if (!minimised) {
      setUnread(0);
      setFlashingSender(null);
      setFlashOn(false);
      if (flashIntervalRef.current) clearInterval(flashIntervalRef.current);
      setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: "smooth" }), 80);
    }
  }, [minimised, messages]);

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

  // Dragging
  const onMouseDown = (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const rect = panelRef.current?.getBoundingClientRect();
    if (!rect) return;
    dragMovedRef.current = false;
    setDragging(true);
    setDragOffset({ x: e.clientX - rect.left, y: e.clientY - rect.top });
  };

  useEffect(() => {
    if (!dragging) return;
    const onMove = (e) => {
      dragMovedRef.current = true;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const rect = panelRef.current?.getBoundingClientRect();
      const w = rect?.width || 320;
      const h = rect?.height || 48;
      const newX = Math.max(0, Math.min(vw - w, e.clientX - dragOffset.x));
      const newY = Math.max(0, Math.min(vh - h, e.clientY - dragOffset.y));
      panelRef.current.style.left = newX + "px";
      panelRef.current.style.top = newY + "px";
      panelRef.current.style.bottom = "auto";
      panelRef.current.style.right = "auto";
    };
    const onUp = () => setDragging(false);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => { window.removeEventListener("mousemove", onMove); window.removeEventListener("mouseup", onUp); };
  }, [dragging, dragOffset]);

  if (!chatPermission) return null;

  const isGeneral = selectedChannel === "general";
  const dmEmail = isGeneral ? null : selectedChannel.replace("dm:", "");
  const dmUser = users.find(u => u.email === dmEmail);
  const dmName = dmEmail ? (dmEmail.split("@")[0]) : null;

  // Unread DM count per user
  const dmUnread = (email) => {
    const otherEmail = email;
    return allMessages.filter(m =>
      (m.channel === `dm:${otherEmail}:${currentUser?.email}`) &&
      !m.is_read
    ).length;
  };

  const channelLabel = isGeneral ? "Team Chat" : `@ ${dmName}`;

  return (
    <div
      ref={panelRef}
      className="fixed z-[9999] select-none"
      style={{ bottom: 24, left: 24, width: 320 }}
    >
      {/* Minimised FAB */}
      {minimised ? (
        <button
          onMouseDown={onMouseDown}
          onClick={() => { if (!dragMovedRef.current) setMinimised(false); }}
          className="flex items-center gap-2 px-4 py-3 rounded-2xl shadow-xl text-white font-medium text-sm cursor-grab active:cursor-grabbing w-full transition-all duration-300"
          style={{
            backgroundColor: flashingSender
              ? (flashOn ? flashingSender.color : "#ffffff")
              : myColor,
            color: flashingSender && !flashOn ? flashingSender.color : "#ffffff",
            boxShadow: flashingSender && flashOn ? `0 0 18px 4px ${flashingSender.color}88` : undefined,
          }}
        >
          <GripHorizontal className="h-4 w-4 opacity-60 flex-shrink-0" />
          <MessageSquare className="h-4 w-4 flex-shrink-0" />
          <span className="flex-1 text-left">
            {flashingSender ? `💬 ${flashingSender.name}` : channelLabel}
          </span>
          {unread > 0 && (
            <span
              className="text-xs font-bold rounded-full px-2 py-0.5"
              style={{
                backgroundColor: flashingSender && !flashOn ? flashingSender.color : "#ffffff",
                color: flashingSender && !flashOn ? "#ffffff" : myColor,
              }}
            >
              {unread}
            </span>
          )}
        </button>
      ) : (
        <div className="bg-card border border-border rounded-2xl shadow-2xl flex flex-col overflow-hidden" style={{ height: 440 }}>
          {/* Header */}
          <div
            className="flex items-center gap-2 px-3 py-3 text-white cursor-grab active:cursor-grabbing flex-shrink-0"
            style={{ backgroundColor: myColor }}
            onMouseDown={onMouseDown}
          >
            <GripHorizontal className="h-4 w-4 opacity-60" />
            {!isGeneral && (
              <button
                onMouseDown={e => e.stopPropagation()}
                onClick={() => setSelectedChannel("general")}
                className="hover:opacity-70 p-0.5 rounded transition-opacity"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            )}
            <MessageSquare className="h-4 w-4" />
            <span className="font-semibold text-sm flex-1">{channelLabel}</span>
            {/* User picker button */}
            <button
              onMouseDown={e => e.stopPropagation()}
              onClick={() => setShowUserList(v => !v)}
              className="hover:opacity-70 p-1 rounded transition-opacity"
              title="Choose recipient"
            >
              <Users className="h-4 w-4" />
            </button>
            <button
              onMouseDown={e => e.stopPropagation()}
              onClick={() => setMinimised(true)}
              className="hover:opacity-70 p-1 rounded transition-opacity"
            >
              <Minus className="h-4 w-4" />
            </button>
          </div>

          {/* User list dropdown */}
          {showUserList && (
            <div className="bg-card border-b border-border flex-shrink-0">
              <button
                className={`w-full flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-muted transition-colors ${isGeneral ? "bg-muted font-semibold" : ""}`}
                onClick={() => { setSelectedChannel("general"); setShowUserList(false); }}
              >
                <div className="h-7 w-7 rounded-full bg-primary/20 flex items-center justify-center flex-shrink-0">
                  <Users className="h-3.5 w-3.5 text-primary" />
                </div>
                <span className="flex-1 text-left text-foreground">Everyone (General)</span>
              </button>
              {users.map(u => {
                const name = u.email.split("@")[0];
                const channel = `dm:${u.email}`;
                const active = selectedChannel === channel;
                const unreadCount = dmUnread(u.email);
                return (
                  <button
                    key={u.email}
                    className={`w-full flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-muted transition-colors ${active ? "bg-muted font-semibold" : ""}`}
                    onClick={() => { setSelectedChannel(channel); setShowUserList(false); }}
                  >
                    <Avatar name={name} email={u.email} color={u.color} size={7} />
                    <span className="flex-1 text-left text-foreground capitalize">{name}</span>
                    {unreadCount > 0 && (
                      <span className="bg-primary text-white text-xs font-bold rounded-full px-1.5 py-0.5">{unreadCount}</span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-3 space-y-3 bg-background">
            {messages.length === 0 && (
              <p className="text-center text-xs text-muted-foreground mt-4">
                {isGeneral ? "No messages yet. Say hello! 👋" : `Start a conversation with ${dmName} 👋`}
              </p>
            )}
            {messages.map((msg) => {
              const isMe = msg.sender_email === currentUser?.email;
              return (
                <div key={msg.id} className={`flex gap-2 ${isMe ? "flex-row-reverse" : "flex-row"}`}>
                  <Avatar name={msg.sender_name} email={msg.sender_email} color={msg.sender_color} />
                  <div className={`max-w-[75%] ${isMe ? "items-end" : "items-start"} flex flex-col gap-0.5`}>
                    <span className="text-xs text-muted-foreground px-1">
                      {isMe ? "You" : msg.sender_name || msg.sender_email?.split("@")[0]}
                    </span>
                    <div
                      className="px-3 py-2 rounded-2xl text-sm leading-snug break-words text-white"
                      style={{ backgroundColor: msg.sender_color || DEFAULT_COLOR }}
                    >
                      {msg.message}
                    </div>
                  </div>
                </div>
              );
            })}
            <div ref={messagesEndRef} />
          </div>

          {/* Input */}
          <div className="flex items-center gap-2 p-3 border-t border-border bg-card flex-shrink-0">
            <input
              className="flex-1 bg-muted rounded-xl px-3 py-2 text-sm outline-none text-foreground placeholder:text-muted-foreground"
              placeholder={isGeneral ? "Message everyone..." : `Message ${dmName}...`}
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
      )}
    </div>
  );
}
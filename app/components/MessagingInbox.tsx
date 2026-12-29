"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  FiArrowLeft,
  FiChevronRight,
  FiLoader,
  FiMessageCircle,
  FiSearch,
  FiUsers,
} from "react-icons/fi";
import { IoCheckmark, IoCheckmarkDone } from "react-icons/io5";

type Peer = {
  id?: string | number;
  name?: string;
  photoUrl?: string | null;
  headline?: string;
};

type Conversation = {
  id: number;
  peer?: Peer;
  lastMessage?: { text?: string; author?: string; sentAt?: string } | null;
  unreadCount?: number;
  lastMessageAt?: string;
};

type Message = {
  id: number | string;
  author?: "me" | "peer";
  text?: string;
  sentAt?: string;
  read?: boolean;
  sender?: { id?: string; name?: string; photoUrl?: string | null };
};

type CurrentUser = {
  id?: number;
  name?: string;
  image?: string | null;
};

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function formatListTime(isoString?: string) {
  if (!isoString) return "";
  const time = new Date(isoString);
  if (Number.isNaN(time.getTime())) return "";
  const now = new Date();
  const sameDay =
    now.getFullYear() === time.getFullYear() &&
    now.getMonth() === time.getMonth() &&
    now.getDate() === time.getDate();
  if (sameDay) {
    const hour = time.getHours() % 12 || 12;
    const minute = String(time.getMinutes()).padStart(2, "0");
    return `${hour}:${minute} ${time.getHours() >= 12 ? "PM" : "AM"}`;
  }
  return `${time.getDate()} ${MONTHS[time.getMonth()]}`;
}

function formatMessageTime(isoString?: string) {
  if (!isoString) return "";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  if (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  ) {
    return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  }
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

function Avatar({
  name,
  photoUrl,
  size,
  className = "",
}: {
  name?: string;
  photoUrl?: string | null;
  size: number;
  className?: string;
}) {
  const [broken, setBroken] = useState(false);
  const photo = (photoUrl || "").trim();
  const label = (name || "User").trim();
  const initials =
    label
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join("") || "U";

  if (photo && !broken) {
    return (
      <img
        src={photo}
        alt={label}
        onError={() => setBroken(true)}
        style={{ width: size, height: size }}
        className={`${className} shrink-0 rounded-full object-cover`}
      />
    );
  }
  return (
    <span
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.34),
      }}
      className={`${className} flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#FF8A65] via-[#E91E63] to-[#8E24AA] font-semibold text-white`}
    >
      {initials}
    </span>
  );
}

export default function MessagingInbox({
  role = "student",
}: {
  role?: "student" | "teacher";
}) {
  const isTeacher = role === "teacher";
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [me, setMe] = useState<CurrentUser | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const loadConversations = useCallback(async () => {
    try {
      const res = await fetch("/api/conversations", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Could not load conversations");
      const list: Conversation[] = Array.isArray(data.conversations) ? data.conversations : [];
      setConversations(list);
      setSelectedId((current) => {
        if (current && list.some((item) => item.id === current)) return current;
        const fromQuery = Number(new URLSearchParams(window.location.search).get("c"));
        if (fromQuery && list.some((item) => item.id === fromQuery)) return fromQuery;
        // On phones the inbox opens first; on desktop the first thread is
        // selected right away, matching the split layout.
        const isDesktop = window.matchMedia("(min-width: 768px)").matches;
        return isDesktop ? list[0]?.id ?? null : null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load conversations");
    } finally {
      setLoadingList(false);
    }
  }, []);

  const loadMessages = useCallback(async (conversationId: number, silent = false) => {
    if (!silent) setLoadingMessages(true);
    try {
      const res = await fetch(`/api/conversations/${conversationId}/messages`, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Could not load messages");
      setMessages(Array.isArray(data.messages) ? data.messages : []);
      setConversations((prev) =>
        prev.map((item) =>
          item.id === conversationId ? { ...item, unreadCount: 0 } : item,
        ),
      );
    } catch (err) {
      if (!silent) setError(err instanceof Error ? err.message : "Could not load messages");
    } finally {
      if (!silent) setLoadingMessages(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadConversations();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadConversations]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/me", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.user) {
          setMe({
            id: data.user.id,
            name: data.user.name,
            image: data.user.image ?? null,
          });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let poll: ReturnType<typeof setInterval> | undefined;
    const timer = setTimeout(() => {
      if (!selectedId) {
        setMessages([]);
        return;
      }
      void loadMessages(selectedId);
      const url = new URL(window.location.href);
      url.searchParams.set("c", String(selectedId));
      window.history.replaceState(null, "", url.toString());
      poll = setInterval(() => void loadMessages(selectedId, true), 8000);
    }, 0);
    return () => {
      clearTimeout(timer);
      if (poll) clearInterval(poll);
    };
  }, [selectedId, loadMessages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  const selected = conversations.find((item) => item.id === selectedId) || null;
  const unreadTotal = conversations.reduce((sum, item) => sum + Number(item.unreadCount || 0), 0);

  const closeConversation = () => {
    setSelectedId(null);
    const url = new URL(window.location.href);
    url.searchParams.delete("c");
    window.history.replaceState(null, "", url.toString());
  };

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    const body = text.trim();
    if (!body || !selectedId || sending) return;

    const optimisticId = `optimistic-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const optimistic: Message = {
      id: optimisticId,
      author: "me",
      text: body,
      sentAt: new Date().toISOString(),
      read: false,
      sender: { name: me?.name || "You", photoUrl: me?.image ?? null },
    };

    setText("");
    setSending(true);
    setError("");
    setMessages((prev) => [...prev, optimistic]);
    const sentAt = new Date().toISOString();
    setConversations((prev) => {
      const updated = prev.map((item) =>
        item.id === selectedId
          ? {
              ...item,
              lastMessage: { text: body, author: "me", sentAt },
              lastMessageAt: sentAt,
            }
          : item,
      );
      return [...updated].sort(
        (a, b) => new Date(b.lastMessageAt || 0).getTime() - new Date(a.lastMessageAt || 0).getTime(),
      );
    });

    try {
      const res = await fetch(`/api/conversations/${selectedId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Could not send message");
      setMessages((prev) =>
        prev.map((message) =>
          message.id === optimisticId
            ? {
                ...(data as Message),
                author: "me",
                sender: (data as Message).sender || optimistic.sender,
              }
            : message,
        ),
      );
    } catch (err) {
      setMessages((prev) => prev.filter((message) => message.id !== optimisticId));
      setText(body);
      setError(`Failed to send message: ${err instanceof Error ? err.message : "Please try again."}`);
    } finally {
      setSending(false);
    }
  };

  const subtitle = loadingList
    ? "Loading your conversations..."
    : error
      ? `Conversations with your ${isTeacher ? "students" : "tutors"}`
      : conversations.length > 0
        ? `${conversations.length} conversation${conversations.length === 1 ? "" : "s"} with your ${isTeacher ? "students" : "tutors"}`
        : `Conversations with your ${isTeacher ? "students" : "tutors"}`;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-[24px] font-semibold tracking-[-0.4px] text-[#21121f]">Messages</h1>
        <p className="mt-0.5 truncate text-[12.5px] text-slate-500">{subtitle}</p>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[12.5px] text-rose-700">
          <span className="min-w-0 flex-1 break-words">{error}</span>
          <button
            type="button"
            onClick={() => {
              setError("");
              if (selectedId) {
                void loadMessages(selectedId);
              } else {
                setLoadingList(true);
                void loadConversations();
              }
            }}
            className="shrink-0 font-semibold underline decoration-rose-300 underline-offset-2"
          >
            Retry
          </button>
        </div>
      )}

      {loadingList ? (
        <div className="flex min-h-[420px] items-center justify-center rounded-2xl border border-[#F1E4EA] bg-white">
          <FiLoader className="size-7 animate-spin text-[#E91E63]" />
        </div>
      ) : conversations.length === 0 ? (
        <div className="rounded-2xl border border-[#F1E4EA] bg-white px-8 py-16 text-center shadow-[0_8px_30px_rgba(15,23,42,0.04)]">
          <span className="mx-auto grid size-24 place-items-center rounded-full bg-[#E91E63]/10 text-[#E91E63]">
            <FiMessageCircle className="size-11" />
          </span>
          <h2 className="mt-5 text-[20px] font-semibold tracking-[-0.4px] text-[#21121f]">
            No messages yet
          </h2>
          {isTeacher ? (
            <p className="mx-auto mt-2 max-w-sm text-[13.5px] leading-relaxed text-slate-500">
              Messages from your students will appear here. Open a student from Clients &amp;
              Students and tap the message button to start a chat.
            </p>
          ) : (
            <p className="mx-auto mt-2 max-w-sm whitespace-pre-line text-[13.5px] leading-relaxed text-slate-500">
              {"Start a conversation with a tutor.\nYour messages will appear here."}
            </p>
          )}
          <div className="mt-6 flex justify-center">
            {isTeacher ? (
              <Link
                href="/teacher/students"
                className="inline-flex items-center gap-2 rounded-[14px] bg-gradient-to-br from-[#E91E63] to-[#8B5CF6] px-5 py-3 text-sm font-semibold text-white transition hover:brightness-105"
              >
                <FiUsers className="size-4" />
                View students
              </Link>
            ) : (
              <Link
                href="/student/find-tutor"
                className="inline-flex items-center gap-2 rounded-[14px] bg-[#E91E63] px-5 py-3 text-sm font-semibold text-white transition hover:brightness-105"
              >
                <FiSearch className="size-4" />
                Find a Tutor
              </Link>
            )}
          </div>
          {!isTeacher && (
            <p className="mt-3 text-xs leading-relaxed text-slate-500">
              Open a tutor profile and tap Message to start chatting.
            </p>
          )}
        </div>
      ) : (
        <div className="flex min-h-[560px] flex-col overflow-hidden rounded-2xl border border-[#F1E4EA] bg-white shadow-[0_8px_30px_rgba(15,23,42,0.04)] md:grid md:h-[calc(100vh-210px)] md:min-h-[540px] md:max-h-[780px] md:grid-cols-[340px_minmax(0,1fr)]">
          <section
            className={`min-h-0 flex-1 flex-col overflow-hidden md:flex md:border-r md:border-[#F1E4EA] ${
              selectedId ? "hidden md:flex" : "flex"
            }`}
          >
            <div className="flex-1 space-y-2.5 overflow-y-auto bg-white p-3">
              {conversations.map((conversation) => {
                const active = conversation.id === selectedId;
                const peer = conversation.peer;
                const peerName = peer?.name || "User";
                const peerHeadline = (peer?.headline || "").trim();
                const lastText = conversation.lastMessage?.text || "";
                const previewText = lastText || "No messages yet";
                const lastIsMine = conversation.lastMessage?.author === "me";
                const unread = Number(conversation.unreadCount || 0);
                return (
                  <button
                    key={conversation.id}
                    type="button"
                    onClick={() => setSelectedId(conversation.id)}
                    className={`flex w-full items-center gap-3 rounded-[18px] border p-3 text-left transition ${
                      active
                        ? "border-[#E91E63] bg-[#FFF7FA]"
                        : "border-[#F1E9EE] bg-white hover:border-[#E7D6DE] hover:bg-[#FFFBFD]"
                    }`}
                  >
                    <Avatar
                      name={peerName}
                      photoUrl={peer?.photoUrl}
                      size={52}
                      className="border border-[#F1E4EA]"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-[14.5px] font-semibold tracking-[-0.2px] text-[#21121f]">
                          {peerName}
                        </p>
                        {conversation.lastMessage?.sentAt && (
                          <span className="shrink-0 text-[11px] text-slate-500">
                            {formatListTime(conversation.lastMessage.sentAt)}
                          </span>
                        )}
                      </div>
                      {peerHeadline && (
                        <p className="mt-0.5 truncate text-[11.5px] font-medium text-slate-500">
                          {peerHeadline}
                        </p>
                      )}
                      <p
                        className={`mt-1 truncate text-[12.5px] text-slate-500 ${
                          lastIsMine ? "font-normal" : "font-medium"
                        }`}
                      >
                        {previewText}
                      </p>
                    </div>
                    {unread > 0 ? (
                      <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-[#E91E63] px-1.5 text-[10px] font-semibold text-white">
                        {unread > 99 ? "99+" : unread}
                      </span>
                    ) : (
                      <span className="w-1.5 shrink-0" />
                    )}
                    <FiChevronRight className="size-4 shrink-0 text-slate-400" />
                  </button>
                );
              })}
            </div>
          </section>

          <section
            className={`min-h-0 flex-1 flex-col bg-[#FFFBFD] ${
              selectedId ? "flex" : "hidden md:flex"
            }`}
          >
            {selected ? (
              <>
                <div className="flex items-center gap-2.5 border-b border-[#F1E4EA] bg-white px-4 py-3">
                  <button
                    type="button"
                    onClick={closeConversation}
                    className="grid size-9 shrink-0 place-items-center rounded-full border border-[#F1E4EA] bg-white text-[#21121f] shadow-sm md:hidden"
                    aria-label="Back to conversations"
                  >
                    <FiArrowLeft className="size-4.5" />
                  </button>
                  <Avatar
                    name={selected.peer?.name}
                    photoUrl={selected.peer?.photoUrl}
                    size={40}
                    className="border border-[#F1E4EA]"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-semibold text-[#21121f]">
                      {selected.peer?.name || "User"}
                    </p>
                    <p className="truncate text-[11.5px] text-slate-500">
                      {selected.peer?.headline?.trim() || "CoachPlus chat"}
                    </p>
                  </div>
                </div>

                <div className="flex-1 space-y-2 overflow-y-auto px-3 py-3 sm:px-4">
                  {loadingMessages ? (
                    <div className="flex justify-center py-12">
                      <FiLoader className="size-5 animate-spin text-[#E91E63]" />
                    </div>
                  ) : messages.length === 0 ? (
                    <div className="flex h-full flex-col items-center justify-center py-14 text-center">
                      <FiMessageCircle className="size-11 text-slate-300" />
                      <p className="mt-3 text-[15px] font-medium text-slate-500">
                        No messages yet
                      </p>
                      <p className="mt-1.5 max-w-xs text-[12.5px] leading-relaxed text-slate-500">
                        Start the conversation with {selected.peer?.name || "your tutor"}.
                      </p>
                    </div>
                  ) : (
                    messages.map((message) => {
                      const mine = message.author === "me";
                      const name = mine
                        ? message.sender?.name || me?.name || "You"
                        : message.sender?.name || selected.peer?.name || "User";
                      const photo = mine
                        ? message.sender?.photoUrl ?? me?.image ?? null
                        : message.sender?.photoUrl ?? selected.peer?.photoUrl ?? null;
                      return (
                        <div
                          key={message.id}
                          className={`flex items-end gap-1.5 ${mine ? "justify-end" : "justify-start"}`}
                        >
                          {!mine && (
                            <Avatar
                              name={name}
                              photoUrl={photo}
                              size={28}
                              className="border-[1.2px] border-white"
                            />
                          )}
                          <div
                            className={`max-w-[72%] rounded-xl p-3 sm:max-w-[66%] ${
                              mine
                                ? "rounded-br-none bg-[#E91E63] text-white"
                                : "rounded-bl-none bg-[#F3F3F4] text-[#0F172A]"
                            }`}
                          >
                            <p className="whitespace-pre-wrap break-words text-[13.5px] leading-[1.4]">
                              {message.text}
                            </p>
                            <div
                              className={`mt-1 flex items-center gap-1 ${
                                mine ? "justify-end" : "justify-start"
                              }`}
                            >
                              <span
                                className={`text-[9.5px] ${
                                  mine ? "text-white/70" : "text-slate-500"
                                }`}
                              >
                                {formatMessageTime(message.sentAt)}
                              </span>
                              {mine &&
                                (message.read ? (
                                  <IoCheckmarkDone className="size-3 text-emerald-400" />
                                ) : (
                                  <IoCheckmark className="size-3 text-white/50" />
                                ))}
                            </div>
                          </div>
                          {mine && (
                            <Avatar
                              name={name}
                              photoUrl={photo}
                              size={28}
                              className="border-[1.2px] border-white"
                            />
                          )}
                        </div>
                      );
                    })
                  )}
                  <div ref={bottomRef} />
                </div>

                <form
                  onSubmit={send}
                  className="flex items-center gap-2 border-t border-[#F1E4EA] bg-white px-3 pb-2 pt-1 sm:pb-3"
                >
                  <input
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder="Message"
                    className="h-10 min-w-0 flex-1 rounded-full bg-[#FFFBFD] px-4 text-[13.5px] text-[#21121f] outline-none placeholder:text-slate-400 focus:ring-2 focus:ring-[#E91E63]/20"
                  />
                  <button
                    type="submit"
                    disabled={!text.trim() || sending}
                    className={`grid size-9 shrink-0 place-items-center rounded-full text-white transition ${
                      !text.trim() || sending
                        ? "bg-[#E91E63]/35"
                        : "bg-[#E91E63] hover:brightness-105 active:scale-95"
                    }`}
                    aria-label="Send message"
                  >
                    {sending ? (
                      <FiLoader className="size-4 animate-spin" />
                    ) : (
                      <FiArrowLeft className="size-4.5 rotate-180" />
                    )}
                  </button>
                </form>
              </>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
                <FiMessageCircle className="size-11 text-slate-300" />
                <p className="mt-3 text-[15px] font-medium text-slate-500">Select a conversation</p>
                <p className="mt-1 text-[12.5px] text-slate-500">
                  Your messages with {isTeacher ? "students" : "tutors"} will appear here.
                </p>
                {unreadTotal > 0 && (
                  <p className="mt-2 text-xs text-slate-400">{unreadTotal} unread messages</p>
                )}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

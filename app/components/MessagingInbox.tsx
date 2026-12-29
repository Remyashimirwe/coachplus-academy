"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FiArrowLeft,
  FiLoader,
  FiMessageCircle,
  FiSearch,
  FiSend,
} from "react-icons/fi";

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
  id: number;
  author?: "me" | "peer";
  text?: string;
  sentAt?: string;
  sender?: { name?: string; photoUrl?: string | null };
};

function PeerAvatar({ peer, className = "size-11" }: { peer?: Peer; className?: string }) {
  const [broken, setBroken] = useState(false);
  const photo = (peer?.photoUrl || "").trim();
  if (photo && !broken) {
    return (
      <img
        src={photo}
        alt={peer?.name || "User"}
        onError={() => setBroken(true)}
        className={`${className} shrink-0 rounded-full object-cover`}
      />
    );
  }
  return (
    <span
      className={`${className} flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#FF8A65] via-[#E91E63] to-[#8E24AA] text-sm font-bold text-white`}
    >
      {(peer?.name || "U").charAt(0).toUpperCase()}
    </span>
  );
}

export default function MessagingInbox() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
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
        return list[0]?.id ?? null;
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
  const filteredConversations = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return conversations;
    return conversations.filter((item) =>
      `${item.peer?.name || ""} ${item.peer?.headline || ""} ${item.lastMessage?.text || ""}`
        .toLowerCase()
        .includes(query),
    );
  }, [conversations, search]);
  const unreadTotal = conversations.reduce((sum, item) => sum + Number(item.unreadCount || 0), 0);

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    const body = text.trim();
    if (!body || !selectedId || sending) return;
    setSending(true);
    setError("");
    try {
      const res = await fetch(`/api/conversations/${selectedId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Could not send message");
      setMessages((prev) => [...prev, data as Message]);
      setText("");
      setConversations((prev) => {
        const updated = prev.map((item) =>
          item.id === selectedId
            ? {
                ...item,
                lastMessage: { text: body, author: "me", sentAt: new Date().toISOString() },
                lastMessageAt: new Date().toISOString(),
              }
            : item,
        );
        return [...updated].sort(
          (a, b) => new Date(b.lastMessageAt || 0).getTime() - new Date(a.lastMessageAt || 0).getTime(),
        );
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send message");
    } finally {
      setSending(false);
    }
  };

  if (loadingList) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <FiLoader className="size-7 animate-spin text-[#E91E63]" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[25.2px] font-extrabold tracking-[-0.04em] text-[#16121A]">Messages</h1>
          <p className="mt-1 text-sm text-slate-600">
            Chat with your tutors and keep lesson details in one place.
          </p>
        </div>
        <Link href="/tutors" className="rounded-xl border border-[#16121A] px-4 py-2.5 text-sm font-semibold text-[#16121A] hover:bg-[#16121A] hover:text-white">
          Find a tutor
        </Link>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      <div className="grid min-h-[620px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_8px_30px_rgba(15,23,42,0.04)] md:grid-cols-[340px_minmax(0,1fr)]">
        <section className={`border-r border-slate-100 ${selectedId ? "hidden md:block" : "block"}`}>
          <div className="border-b border-slate-100 p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#16121A]">Inbox</h2>
              {unreadTotal > 0 && (
                <span className="rounded-full bg-[#E91E63] px-2 py-0.5 text-[9px] font-bold text-white">
                  {unreadTotal} unread
                </span>
              )}
            </div>
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-slate-200 px-3">
              <FiSearch className="size-4 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search conversations"
                className="h-10 flex-1 bg-transparent text-sm outline-none"
              />
            </div>
          </div>
          <div className="max-h-[540px] overflow-y-auto">
            {filteredConversations.length === 0 ? (
              <div className="p-8 text-center">
                <FiMessageCircle className="mx-auto size-8 text-slate-300" />
                <p className="mt-3 text-sm font-semibold text-slate-600">No conversations yet</p>
                <p className="mt-1 text-xs text-slate-500">Open a tutor profile to send a message.</p>
              </div>
            ) : (
              filteredConversations.map((conversation) => {
                const active = conversation.id === selectedId;
                return (
                  <button
                    key={conversation.id}
                    type="button"
                    onClick={() => setSelectedId(conversation.id)}
                    className={`flex w-full items-center gap-3 border-b border-slate-50 px-4 py-3.5 text-left transition ${
                      active ? "bg-[#fff2f7]" : "hover:bg-slate-50"
                    }`}
                  >
                    <PeerAvatar peer={conversation.peer} className="size-11" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-sm font-bold text-[#16121A]">
                          {conversation.peer?.name || "User"}
                        </p>
                        {!!conversation.unreadCount && (
                          <span className="grid size-5 shrink-0 place-items-center rounded-full bg-[#E91E63] text-[9px] font-bold text-white">
                            {conversation.unreadCount}
                          </span>
                        )}
                      </div>
                      <p className="truncate text-[9.9px] text-slate-500">
                        {conversation.peer?.headline || "CoachPlus user"}
                      </p>
                      <p className="mt-1 truncate text-xs text-slate-500">
                        {conversation.lastMessage?.author === "me" ? "You: " : ""}
                        {conversation.lastMessage?.text || "Start the conversation"}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        <section className={`flex min-h-[620px] flex-col ${selectedId ? "flex" : "hidden md:flex"}`}>
          {selected ? (
            <>
              <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3.5">
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 md:hidden"
                  aria-label="Back to conversations"
                >
                  <FiArrowLeft className="size-5" />
                </button>
                <PeerAvatar peer={selected.peer} className="size-10" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-[#16121A]">{selected.peer?.name || "User"}</p>
                  <p className="truncate text-[9.9px] text-slate-500">
                    {selected.peer?.headline || "CoachPlus Academy"}
                  </p>
                </div>
              </div>

              <div className="flex-1 space-y-3 overflow-y-auto bg-[#fbfafc] p-4 sm:p-5">
                {loadingMessages ? (
                  <div className="flex justify-center py-12">
                    <FiLoader className="size-5 animate-spin text-[#E91E63]" />
                  </div>
                ) : messages.length === 0 ? (
                  <div className="py-14 text-center">
                    <FiMessageCircle className="mx-auto size-9 text-slate-300" />
                    <p className="mt-3 text-sm font-semibold text-slate-600">Say hello to {selected.peer?.name || "your tutor"}</p>
                    <p className="mt-1 text-xs text-slate-500">Ask about their schedule, subjects or learning plan.</p>
                  </div>
                ) : (
                  messages.map((message) => {
                    const mine = message.author === "me";
                    return (
                      <div key={message.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                        <div
                          className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                            mine
                              ? "rounded-br-md bg-[#E91E63] text-white"
                              : "rounded-bl-md border border-slate-200 bg-white text-slate-700"
                          }`}
                        >
                          <p className="whitespace-pre-wrap break-words">{message.text}</p>
                          {message.sentAt && (
                            <p className={`mt-1 text-[9px] ${mine ? "text-white/70" : "text-slate-400"}`}>
                              {new Date(message.sentAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={bottomRef} />
              </div>

              <form onSubmit={send} className="flex items-center gap-2 border-t border-slate-100 bg-white p-3 sm:p-4">
                <input
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Write a message..."
                  className="h-11 min-w-0 flex-1 rounded-xl border border-slate-200 px-3.5 text-sm outline-none focus:border-[#16121A]"
                />
                <button
                  type="submit"
                  disabled={!text.trim() || sending}
                  className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#16121A] text-white disabled:opacity-50"
                  aria-label="Send message"
                >
                  {sending ? <FiLoader className="size-4 animate-spin" /> : <FiSend className="size-4" />}
                </button>
              </form>
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              <FiMessageCircle className="size-10 text-slate-300" />
              <p className="mt-3 font-bold text-slate-700">Select a conversation</p>
              <p className="mt-1 text-sm text-slate-500">Your messages with tutors will appear here.</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

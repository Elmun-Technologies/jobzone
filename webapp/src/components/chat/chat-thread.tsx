"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useSession } from "@/components/auth/session-provider";
import { buttonVariants } from "@/components/ui/button";
import { markConversationRead } from "@/lib/actions/chat";
import type { ChatMessage } from "@/lib/data/chat";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

const MAX_MESSAGE_LENGTH = 4000;

export function ChatThread({
  conversationId,
  currentUserId,
  initial,
}: {
  conversationId: string;
  currentUserId: string;
  initial: ChatMessage[];
}) {
  const t = useTranslations("chat");
  const tc = useTranslations("common");
  const { refresh: refreshSession } = useSession();
  const supabase = useMemo(() => createClient(), []);
  const [liveAdded, setLiveAdded] = useState<ChatMessage[]>([]);
  const [editedById, setEditedById] = useState<Record<string, string>>({});
  const [deletedIds, setDeletedIds] = useState<Record<string, true>>({});
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  const messages = useMemo(() => {
    const merged: ChatMessage[] = [];
    const seen = new Set<string>();
    for (const m of [...initial, ...liveAdded]) {
      if (seen.has(m.id) || deletedIds[m.id]) continue;
      seen.add(m.id);
      const edited = editedById[m.id];
      merged.push(edited !== undefined ? { ...m, content: edited } : m);
    }
    return merged;
  }, [deletedIds, editedById, initial, liveAdded]);

  const syncRead = useCallback(() => {
    void markConversationRead(conversationId)
      .then((res) => {
        if (res.ok) refreshSession();
      })
      .catch(() => {});
  }, [conversationId, refreshSession]);

  // Mark conversation read on open so last_read_at and the header bell badge
  // stay synchronized when entering directly via /account/messages/[id].
  useEffect(() => {
    syncRead();
  }, [syncRead]);

  // Subscribe to new and edited/soft-deleted messages in this conversation.
  useEffect(() => {
    const channel = supabase
      .channel(`messages:${conversationId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          const m = payload.new as Record<string, unknown>;
          if (m.deleted_at) return;
          const msg: ChatMessage = {
            id: String(m.id),
            senderId: String(m.sender_id),
            content: typeof m.content === "string" ? m.content : "",
            createdAt: typeof m.created_at === "string" ? m.created_at : null,
          };
          setLiveAdded((prev) =>
            prev.some((x) => x.id === msg.id) ? prev : [...prev, msg],
          );
          if (msg.senderId !== currentUserId) {
            syncRead();
          }
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          const m = payload.new as Record<string, unknown>;
          const id = String(m.id);
          if (m.deleted_at) {
            setDeletedIds((prev) =>
              prev[id] ? prev : { ...prev, [id]: true },
            );
            return;
          }
          if (typeof m.content === "string") {
            const nextContent = m.content;
            setEditedById((prev) =>
              prev[id] === nextContent ? prev : { ...prev, [id]: nextContent },
            );
          }
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [conversationId, currentUserId, supabase, syncRead]);

  // Keep the newest message in view by scrolling the message list itself.
  // scrollIntoView() also scrolls the page, which pushed the conversation
  // above the viewport on open and left only the input visible.
  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages.length]);

  async function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = text.trim();
    if (!content || content.length > MAX_MESSAGE_LENGTH || sending) return;
    setSending(true);
    setText("");
    setSendError(false);
    try {
      // Return the inserted row and append it directly (deduped by id against
      // the realtime echo) — otherwise a message only appears IF realtime is
      // live, so it would silently vanish when the channel isn't subscribed.
      const { data, error } = await supabase
        .from("messages")
        .insert({
          conversation_id: conversationId,
          sender_id: currentUserId,
          content,
        })
        .select()
        .single();
      if (error || !data) {
        setText(content);
        setSendError(true);
      } else {
        const m = data as Record<string, unknown>;
        const msg: ChatMessage = {
          id: String(m.id),
          senderId: String(m.sender_id),
          content: typeof m.content === "string" ? m.content : content,
          createdAt: typeof m.created_at === "string" ? m.created_at : null,
        };
        setLiveAdded((prev) =>
          prev.some((x) => x.id === msg.id) ? prev : [...prev, msg],
        );
      }
    } catch {
      setText(content);
      setSendError(true);
    } finally {
      setSending(false);
    }
  }

  return (
    // Below md the fixed tab bar covers the bottom of the screen: size the
    // thread to the visible viewport so the input stays above it.
    <div className="flex h-[calc(100dvh-16rem)] min-h-72 flex-col md:h-[70vh]">
      <div ref={listRef} className="flex-1 space-y-2 overflow-y-auto p-1">
        {messages.map((m) => (
          <div
            key={m.id}
            className={cn(
              "max-w-[75%] rounded-2xl px-3 py-2 text-sm",
              m.senderId === currentUserId
                ? "bg-ink text-ink-foreground dark:bg-foreground dark:text-background ml-auto"
                : "bg-muted text-foreground",
            )}
          >
            {m.content}
          </div>
        ))}
      </div>

      {sendError ? (
        <p role="alert" className="text-destructive mt-2 text-center text-xs">
          {tc("error")}
        </p>
      ) : null}

      <form onSubmit={send} className="mt-3 flex gap-2">
        <input
          value={text}
          maxLength={MAX_MESSAGE_LENGTH}
          onChange={(e) => setText(e.target.value)}
          placeholder={t("messagePlaceholder")}
          aria-label={t("messagePlaceholder")}
          className="border-border bg-background text-foreground focus-visible:ring-ring h-11 min-w-0 flex-1 rounded-full border px-4 outline-none focus-visible:ring-2"
        />
        <button
          type="submit"
          disabled={sending}
          // An input keeps a ~20ch minimum width unless told otherwise, which
          // pushed "Отправить" past a 360px screen; min-w-0 above lets it give.
          className={cn(
            buttonVariants({ variant: "ink", size: "md" }),
            "shrink-0",
          )}
        >
          {t("send")}
        </button>
      </form>
    </div>
  );
}

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type PostgresHandler = (payload: { new: Record<string, unknown> }) => void;

const mocks = vi.hoisted(() => ({
  serverFrom: vi.fn(),
  getUser: vi.fn(),
  hasSupabase: vi.fn(() => true),
  clientInsertSingle: vi.fn(),
  removeChannel: vi.fn(),
  markConversationRead: vi.fn(),
  startConversationWith: vi.fn(),
  refreshSession: vi.fn(),
  push: vi.fn(),
  toast: vi.fn(),
  handlers: {} as Record<string, PostgresHandler>,
}));

vi.mock("next-intl", () => ({
  useLocale: () => "uz",
  useTranslations: () => (key: string) => key,
}));

vi.mock("@/i18n/navigation", () => ({
  useRouter: () => ({ push: mocks.push }),
}));

vi.mock("@/components/auth/session-provider", () => ({
  useSession: () => ({ refresh: mocks.refreshSession }),
}));

vi.mock("@/components/ui/toast", () => ({
  toast: mocks.toast,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: mocks.serverFrom,
    auth: { getUser: mocks.getUser },
  }),
}));

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => {
    const channelObj = {
      on: (_type: string, opts: { event: string }, cb: PostgresHandler) => {
        mocks.handlers[opts.event] = cb;
        return channelObj;
      },
      subscribe: () => channelObj,
    };
    return {
      channel: () => channelObj,
      removeChannel: mocks.removeChannel,
      from: () => ({
        insert: () => ({
          select: () => ({
            single: mocks.clientInsertSingle,
          }),
        }),
      }),
    };
  },
}));

vi.mock("@/lib/data/supabase-env", () => ({
  hasSupabase: mocks.hasSupabase,
}));

vi.mock("@/lib/actions/chat", () => ({
  markConversationRead: mocks.markConversationRead,
  startConversationWith: mocks.startConversationWith,
}));

import { ChatThread } from "@/components/chat/chat-thread";
import { MessageButton } from "@/components/chat/message-button";
import { getConversation, getMyConversations } from "@/lib/data/chat";

const CONVO_ID = "11111111-1111-1111-1111-111111111111";
const ME_ID = "22222222-2222-2222-2222-222222222222";
const PEER_ID = "33333333-3333-3333-3333-333333333333";

function query(data: unknown, error: unknown = null) {
  const result = { data, error };
  const q = {
    select: vi.fn(),
    eq: vi.fn(),
    neq: vi.fn(),
    in: vi.fn(),
    is: vi.fn(),
    order: vi.fn(),
    limit: vi.fn(),
    maybeSingle: vi.fn().mockResolvedValue(result),
    then: (
      resolve: (v: typeof result) => unknown,
      reject: (e: unknown) => unknown,
    ) => Promise.resolve(result).then(resolve, reject),
  };
  q.select.mockReturnValue(q);
  q.eq.mockReturnValue(q);
  q.neq.mockReturnValue(q);
  q.in.mockReturnValue(q);
  q.is.mockReturnValue(q);
  q.order.mockReturnValue(q);
  q.limit.mockReturnValue(q);
  return q;
}

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  mocks.serverFrom.mockReset();
  mocks.clientInsertSingle.mockReset();
  mocks.markConversationRead.mockReset();
  mocks.startConversationWith.mockReset();
  mocks.refreshSession.mockReset();
  mocks.push.mockReset();
  mocks.toast.mockReset();
  mocks.handlers = {};
  mocks.hasSupabase.mockReturnValue(true);
  mocks.getUser.mockResolvedValue({
    data: { user: { id: ME_ID } },
    error: null,
  });
  mocks.markConversationRead.mockResolvedValue({ ok: true });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("chat server data reads", () => {
  it("throws instead of faking an empty inbox on query failure and hides soft-deleted last messages", async () => {
    mocks.serverFrom.mockReturnValueOnce(query(null, { message: "db down" }));
    await expect(getMyConversations()).rejects.toThrow(
      "Conversations unavailable",
    );

    mocks.serverFrom
      .mockReturnValueOnce(query([{ conversation_id: CONVO_ID }]))
      .mockReturnValueOnce(
        query([
          {
            id: CONVO_ID,
            last_message_at: "2026-12-04T10:00:00Z",
            last_message: {
              content: "O'chirilgan xabar",
              deleted_at: "2026-12-04T10:01:00Z",
            },
          },
        ]),
      )
      .mockReturnValueOnce(
        query([{ conversation_id: CONVO_ID, profile_id: PEER_ID }]),
      )
      .mockReturnValueOnce(
        query([{ id: PEER_ID, full_name: "Dilnoza", avatar_url: null }]),
      );

    const list = await getMyConversations();
    expect(list).toEqual([
      {
        id: CONVO_ID,
        otherName: "Dilnoza",
        otherAvatar: null,
        lastMessage: "",
        lastAt: "2026-12-04T10:00:00Z",
      },
    ]);
  });

  it("distinguishes 404 (missing/invalid UUID) from transient backend errors in getConversation", async () => {
    expect(await getConversation("not-a-uuid")).toBeNull();

    mocks.serverFrom.mockReturnValueOnce(query(null, null));
    expect(await getConversation(CONVO_ID)).toBeNull();

    // Transient error on conversation or messages must throw, not 404 or wipe history.
    mocks.serverFrom.mockReturnValueOnce(query(null, { message: "timeout" }));
    await expect(getConversation(CONVO_ID)).rejects.toThrow(
      "Conversation unavailable",
    );

    mocks.serverFrom
      .mockReturnValueOnce(query({ id: CONVO_ID }))
      .mockReturnValueOnce(query(null, { message: "messages query failed" }));
    await expect(getConversation(CONVO_ID)).rejects.toThrow(
      "Conversation unavailable",
    );
  });
});

describe("ChatThread & MessageButton", () => {
  it("scrolls only the message list to the newest message, never the page", () => {
    // scrollIntoView() also scrolls the window: on open the conversation
    // slid above the viewport and only the input stayed visible.
    const scrollHeight = vi
      .spyOn(Element.prototype, "scrollHeight", "get")
      .mockReturnValue(640);
    let top = 0;
    const scrollTop = vi
      .spyOn(Element.prototype, "scrollTop", "set")
      .mockImplementation((value: number) => {
        top = value;
      });
    try {
      render(
        <ChatThread
          conversationId={CONVO_ID}
          currentUserId={ME_ID}
          initial={[
            {
              id: "m-1",
              senderId: PEER_ID,
              content: "Salom!",
              createdAt: "2026-12-04T10:00:00Z",
            },
          ]}
        />,
      );
      expect(top).toBe(640);
      expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
    } finally {
      scrollHeight.mockRestore();
      scrollTop.mockRestore();
    }
  });

  it("marks read on mount, restores text & unlocks button if send throws, and removes soft-deleted messages live", async () => {
    mocks.clientInsertSingle.mockRejectedValueOnce(new Error("network down"));

    render(
      <ChatThread
        conversationId={CONVO_ID}
        currentUserId={ME_ID}
        initial={[
          {
            id: "m-1",
            senderId: PEER_ID,
            content: "Salom!",
            createdAt: "2026-12-04T10:00:00Z",
          },
        ]}
      />,
    );

    await waitFor(() => {
      expect(mocks.markConversationRead).toHaveBeenCalledWith(CONVO_ID);
      expect(mocks.refreshSession).toHaveBeenCalledOnce();
    });

    const input = screen.getByLabelText("messagePlaceholder");
    const sendBtn = screen.getByRole("button", { name: "send" });
    fireEvent.change(input, { target: { value: "Javob matni" } });
    fireEvent.click(sendBtn);

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("error");
      expect(input).toHaveValue("Javob matni");
      expect(sendBtn).not.toBeDisabled();
    });

    // Soft-delete arriving via Realtime UPDATE removes m-1 from the thread.
    act(() => {
      mocks.handlers.UPDATE?.({
        new: {
          id: "m-1",
          sender_id: PEER_ID,
          content: "Salom!",
          deleted_at: "2026-12-04T10:02:00Z",
        },
      });
    });
    expect(screen.queryByText("Salom!")).toBeNull();
  });

  it("shows a localized toast when MessageButton's server action rejects", async () => {
    mocks.startConversationWith.mockRejectedValueOnce(new Error("offline"));
    render(<MessageButton profileId={PEER_ID} />);
    fireEvent.click(screen.getByRole("button", { name: "message" }));
    await waitFor(() =>
      expect(mocks.toast).toHaveBeenCalledWith({
        title: "startFailed",
        variant: "error",
      }),
    );
  });
});

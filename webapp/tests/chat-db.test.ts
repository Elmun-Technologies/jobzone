// @vitest-environment node
// Exercises migration 0091 on top of the chat + notification schema/RLS chain
// (0004, 0005, 0010, 0027, 0067, 0073) in PGlite.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const db = new PGlite();
const migration0091 = readFileSync(
  new URL(
    "../../supabase/migrations/0091_chat_provisioning_and_message_guards.sql",
    import.meta.url,
  ),
  "utf8",
);

const alice = "00000000-0000-0000-0000-000000000011";
const bob = "00000000-0000-0000-0000-000000000012";
const carol = "00000000-0000-0000-0000-000000000013";
const missing = "00000000-0000-0000-0000-000000000099";

async function asAuth<T>(
  userId: string,
  run: (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.exec("set local role authenticated");
    await tx.query(
      "select set_config('request.jwt.claim.role', 'authenticated', true), set_config('request.jwt.claim.sub', $1, true)",
      [userId],
    );
    return run(tx);
  });
}

async function asAnon<T>(
  run: (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.exec("set local role anon");
    await tx.exec(
      "select set_config('request.jwt.claim.role', 'anon', true), set_config('request.jwt.claim.sub', '', true)",
    );
    return run(tx);
  });
}

beforeAll(async () => {
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;

    create table public.profiles (
      id uuid primary key,
      full_name text
    );

    create table public.conversations (
      id uuid primary key default gen_random_uuid(),
      type text not null default 'direct' check (type in ('direct', 'group')),
      created_at timestamptz not null default now(),
      last_message_id uuid,
      last_message_at timestamptz
    );

    create table public.conversation_participants (
      conversation_id uuid not null references public.conversations(id) on delete cascade,
      profile_id uuid not null references public.profiles(id) on delete cascade,
      role text not null default 'member',
      last_read_at timestamptz,
      joined_at timestamptz not null default now(),
      primary key (conversation_id, profile_id)
    );

    create table public.messages (
      id uuid primary key default gen_random_uuid(),
      conversation_id uuid not null references public.conversations(id) on delete cascade,
      sender_id uuid not null references public.profiles(id) on delete cascade,
      content text,
      type text not null default 'text' check (type in ('text', 'image', 'file', 'system', 'call_event')),
      attachment_url text,
      created_at timestamptz not null default now(),
      edited_at timestamptz,
      deleted_at timestamptz
    );

    alter table public.conversations
      add constraint conversations_last_message_fkey
      foreign key (last_message_id) references public.messages(id) on delete set null;

    create table public.notifications (
      id uuid primary key default gen_random_uuid(),
      recipient_id uuid not null references public.profiles(id) on delete cascade,
      type text not null,
      title text not null,
      body text,
      data jsonb not null default '{}',
      is_read boolean not null default false,
      created_at timestamptz not null default now()
    );

    create or replace function public.is_conversation_participant(p_conversation_id uuid)
    returns boolean language sql stable security definer set search_path = public as $$
      select exists (
        select 1 from public.conversation_participants cp
        where cp.conversation_id = p_conversation_id and cp.profile_id = auth.uid()
      );
    $$;

    alter table public.conversations enable row level security;
    alter table public.conversation_participants enable row level security;
    alter table public.messages enable row level security;
    alter table public.notifications enable row level security;

    create policy "conversations visible to participants"
      on public.conversations for select to authenticated
      using (public.is_conversation_participant(id));

    create policy "participants visible to members"
      on public.conversation_participants for select to authenticated
      using (public.is_conversation_participant(conversation_id));
    create policy "participants update self"
      on public.conversation_participants for update to authenticated
      using (profile_id = auth.uid())
      with check (profile_id = auth.uid());

    create policy "messages visible to participants"
      on public.messages for select to authenticated
      using (public.is_conversation_participant(conversation_id));
    create policy "messages insert by sender participant"
      on public.messages for insert to authenticated
      with check (sender_id = auth.uid() and public.is_conversation_participant(conversation_id));
    create policy "messages update own"
      on public.messages for update to authenticated
      using (sender_id = auth.uid())
      with check (sender_id = auth.uid() and public.is_conversation_participant(conversation_id));

    create policy "notifications own select"
      on public.notifications for select to authenticated
      using (auth.uid() = recipient_id);
    create policy "notifications own update"
      on public.notifications for update to authenticated
      using (auth.uid() = recipient_id)
      with check (auth.uid() = recipient_id);

    create or replace function public.on_message_insert()
    returns trigger language plpgsql security definer set search_path = public as $$
    begin
      update public.conversations
        set last_message_id = new.id, last_message_at = new.created_at
        where id = new.conversation_id;
      return new;
    end;
    $$;
    create trigger trg_message_insert after insert on public.messages
      for each row execute function public.on_message_insert();

    create or replace function public.notify_new_message()
    returns trigger language plpgsql security definer set search_path = public as $$
    begin
      return new;
    end;
    $$;
    create trigger trg_notify_new_message after insert on public.messages
      for each row execute function public.notify_new_message();

    grant usage on schema public, auth to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
    grant select on public.profiles to authenticated;
    grant select on public.conversations to authenticated;
    grant select, update on public.conversation_participants to authenticated;
    grant select, insert, update on public.messages to authenticated;
    grant select, update on public.notifications to authenticated;
  `);

  await db.exec(migration0091);
});

beforeEach(async () => {
  await db.exec(
    "truncate public.notifications, public.messages, public.conversation_participants, public.conversations, public.profiles cascade",
  );
  await db.query(
    "insert into public.profiles (id, full_name) values ($1, 'Alice'), ($2, 'Bob'), ($3, 'Carol')",
    [alice, bob, carol],
  );
});

afterAll(async () => {
  await db.close();
});

describe("0091 chat provisioning and message guards", () => {
  it("revokes anon execution and validates self/missing DM targets", async () => {
    await expect(
      asAnon((tx) =>
        tx.query("select public.get_or_create_direct_conversation($1)", [bob]),
      ),
    ).rejects.toMatchObject({ code: "42501" });

    await expect(
      asAnon((tx) =>
        tx.query("select public.start_direct_conversation($1)", [bob]),
      ),
    ).rejects.toMatchObject({ code: "42501" });

    await expect(
      asAuth(alice, (tx) =>
        tx.query("select public.get_or_create_direct_conversation($1)", [
          alice,
        ]),
      ),
    ).rejects.toMatchObject({ code: "22023" });

    await expect(
      asAuth(alice, (tx) =>
        tx.query("select public.start_direct_conversation(null)"),
      ),
    ).rejects.toMatchObject({ code: "22023" });

    await expect(
      asAuth(alice, (tx) =>
        tx.query("select public.get_or_create_direct_conversation($1)", [
          missing,
        ]),
      ),
    ).rejects.toMatchObject({ code: "P0002" });
  });

  it("reuses the exact 1:1 thread from either participant and ignores 3-party threads", async () => {
    // Seed a 3-person 'direct'-typed anomaly to ensure exact 2-member matching.
    const { rows: grp } = await db.query<{ id: string }>(
      "insert into public.conversations (type) values ('direct') returning id",
    );
    await db.query(
      "insert into public.conversation_participants (conversation_id, profile_id) values ($1, $2), ($1, $3), ($1, $4)",
      [grp[0].id, alice, bob, carol],
    );

    const dmFromAlice = await asAuth(alice, async (tx) => {
      const r = await tx.query<{ id: string }>(
        "select public.get_or_create_direct_conversation($1) as id",
        [bob],
      );
      return r.rows[0].id;
    });
    expect(dmFromAlice).not.toBe(grp[0].id);

    const dmFromBob = await asAuth(bob, async (tx) => {
      const r = await tx.query<{ id: string }>(
        "select public.start_direct_conversation($1) as id",
        [alice],
      );
      return r.rows[0].id;
    });
    expect(dmFromBob).toBe(dmFromAlice);
  });

  it("rejects blank or oversized messages and blocks moving a message across conversations", async () => {
    const convoAB = await asAuth(alice, async (tx) => {
      const r = await tx.query<{ id: string }>(
        "select public.get_or_create_direct_conversation($1) as id",
        [bob],
      );
      return r.rows[0].id;
    });
    const convoAC = await asAuth(alice, async (tx) => {
      const r = await tx.query<{ id: string }>(
        "select public.get_or_create_direct_conversation($1) as id",
        [carol],
      );
      return r.rows[0].id;
    });

    await expect(
      asAuth(alice, (tx) =>
        tx.query(
          "insert into public.messages (conversation_id, sender_id, content) values ($1, $2, '   ')",
          [convoAB, alice],
        ),
      ),
    ).rejects.toThrow(/message_content_empty/);

    await expect(
      asAuth(alice, (tx) =>
        tx.query(
          "insert into public.messages (conversation_id, sender_id, content) values ($1, $2, $3)",
          [convoAB, alice, "x".repeat(4001)],
        ),
      ),
    ).rejects.toThrow(/message_content_too_long/);

    const msgId = await asAuth(alice, async (tx) => {
      const r = await tx.query<{ id: string; content: string }>(
        "insert into public.messages (conversation_id, sender_id, content) values ($1, $2, '  Salom!  ') returning id, content",
        [convoAB, alice],
      );
      expect(r.rows[0].content).toBe("Salom!");
      return r.rows[0].id;
    });

    // Even though Alice belongs to both convoAB and convoAC, moving the message
    // into convoAC is blocked by trg_messages_validate_write.
    await expect(
      asAuth(alice, (tx) =>
        tx.query(
          "update public.messages set conversation_id = $1 where id = $2",
          [convoAC, msgId],
        ),
      ),
    ).rejects.toThrow(/message_identity_immutable/);
  });

  it("rewinds last_message_id on soft delete and marks message notifications read on last_read_at update", async () => {
    const convo = await asAuth(alice, async (tx) => {
      const r = await tx.query<{ id: string }>(
        "select public.get_or_create_direct_conversation($1) as id",
        [bob],
      );
      return r.rows[0].id;
    });

    const m1 = await asAuth(alice, async (tx) => {
      const r = await tx.query<{ id: string }>(
        "insert into public.messages (conversation_id, sender_id, content, created_at) values ($1, $2, 'Birinchi', '2026-12-04T10:00:00Z') returning id",
        [convo, alice],
      );
      return r.rows[0].id;
    });
    const m2 = await asAuth(alice, async (tx) => {
      const r = await tx.query<{ id: string }>(
        "insert into public.messages (conversation_id, sender_id, content, created_at) values ($1, $2, 'Ikkinchi', '2026-12-04T10:01:00Z') returning id",
        [convo, alice],
      );
      return r.rows[0].id;
    });

    // Bob has two unread message notifications for this conversation.
    const unreadBefore = await db.query<{ count: string }>(
      "select count(*)::text as count from public.notifications where recipient_id = $1 and is_read = false",
      [bob],
    );
    expect(unreadBefore.rows[0].count).toBe("2");

    // Soft-deleting m2 rewinds conversations.last_message_id back to m1.
    await asAuth(alice, (tx) =>
      tx.query("update public.messages set deleted_at = now() where id = $1", [
        m2,
      ]),
    );
    const convoRow = await db.query<{ last_message_id: string | null }>(
      "select last_message_id from public.conversations where id = $1",
      [convo],
    );
    expect(convoRow.rows[0].last_message_id).toBe(m1);

    // Bob reads the conversation up to now -> unread message notifications clear.
    await asAuth(bob, (tx) =>
      tx.query(
        "update public.conversation_participants set last_read_at = now() where conversation_id = $1 and profile_id = $2",
        [convo, bob],
      ),
    );
    const unreadAfter = await db.query<{ count: string }>(
      "select count(*)::text as count from public.notifications where recipient_id = $1 and is_read = false",
      [bob],
    );
    expect(unreadAfter.rows[0].count).toBe("0");
  });
});

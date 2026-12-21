import { getNow } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { hasSupabase } from "@/lib/data/supabase-env";
import { ShiftCard } from "./shifts";
import { Interviews } from "./interviews";

export async function HiringInbox({ employer }: { employer: boolean }) {
  if (!hasSupabase()) return null;
  const db = await createClient();
  const [{ data }, { data: shifts }] = await Promise.all([
    db.rpc("hiring_inbox", { employer }),
    db
      .from("my_shifts")
      .select("*")
      .eq("employer", employer)
      .order("shift_start", { ascending: false }),
  ]);
  const ids = new Set(shifts?.map((s) => s.id));
  const rows = Array.isArray(data)
    ? data.filter((r) => !ids.has(r.application_id))
    : [];
  const now = (await getNow()).getTime();
  return (
    <>
      {!!shifts?.length && (
        <section className="my-4">
          <h2 className="text-lg font-semibold">Yolla Smena</h2>
          {shifts.map((s) => (
            <ShiftCard key={s.id} item={s} now={now} />
          ))}
        </section>
      )}
      {!!rows.length && <Interviews rows={rows} employer={employer} />}
    </>
  );
}

import { createClient } from "@/lib/supabase/server";
import { AUTO_FLAG_LABEL } from "@/lib/admin/auto-flags";
import { Link } from "@/i18n/navigation";

const flags: Record<string, string> = {
  ...AUTO_FLAG_LABEL,
  duplicate: "Takroriy e’lon ehtimoli",
  check_unit: "Oylik stavkani tekshiring",
  invalid_pay: "Noto‘g‘ri maosh oralig‘i",
  stale_import: "Import qilinganiga 30 kundan oshgan",
  no_contact: "Aloqa usulini tekshiring",
};
const metrics: Record<string, string> = {
  views: "Ko‘rishlar",
  applications: "Arizalar",
  interviews: "Suhbatga o‘tgan",
  hires: "Ishga olingan",
  applicants: "Nomzodlar",
  returned: "7+ kun o‘tib yana ariza bergan",
};
const reviewLabels: Record<string, string> = {
  missing_map_point: "Xarita uchun joyi aniqlanmagan e’lonlar",
  daily_review: "Oylik deb yozilgan, stavkasi tekshiriladigan e’lonlar",
  offers_unconfirmed: "Ish takliflariga ochiq, tanlov qaydi yo‘q",
  area_unconfirmed: "Hududini ulashgan, tanlov qaydi yo‘q",
  under18: "18 yoshga to‘lmagan ish izlovchilar",
  no_birth_date: "Tug‘ilgan sanasi kiritilmagan ish izlovchilar",
};
interface Risk {
  job_id: string;
  title: string;
  signals: string[];
  quality: number;
  source_import: boolean;
}
export async function HiringHealth({ offset }: { offset: number }) {
  const db = await createClient();
  const [
    { data: m, error },
    { data: review },
    { data: inventory, error: inventoryError },
  ] = await Promise.all([
    db.rpc("hiring_metrics"),
    db.rpc("discovery_review"),
    db.rpc("review_inventory", { p_limit: 21, p_offset: offset }),
  ]);
  if (error || !m)
    return <p role="status">Ko‘rsatkichlarni yuklab bo‘lmadi.</p>;
  const rows = (inventory ?? []) as Risk[];
  return (
    <section className="bg-card mb-6 rounded-3xl p-5">
      <h2 className="text-lg font-semibold">
        Ishga qabul qilish · Oxirgi 30 kun
      </h2>
      <dl className="my-4 grid grid-cols-2 gap-4 lg:grid-cols-3">
        {Object.entries(metrics).map(([key, label]) => (
          <div key={key}>
            <dt className="text-muted-foreground text-sm">{label}</dt>
            <dd className="text-xl font-semibold">{m[key]}</dd>
          </div>
        ))}
      </dl>
      <p>Smena bo‘yicha to‘lov e’tirozlari · {m.unpaid}</p>
      <details className="mt-4">
        <summary className="cursor-pointer font-medium">
          E’lonlar va maxfiylik nazorati
        </summary>
        <p className="text-muted-foreground my-2 text-sm">
          Joriy holat. Hisob egasi sozlamani o‘zgartirganidan keyin tanlov qayd
          etiladi. Eski sozlamalar uchun rozilikni alohida tekshiring.
        </p>
        {review ? (
          <dl className="grid gap-3 sm:grid-cols-2">
            {Object.entries(reviewLabels).map(([k, label]) => (
              <div key={k}>
                <dt className="text-sm">{label}</dt>
                <dd className="text-xl font-semibold">{review[k]}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p role="status">Nazorat ma’lumotlarini yuklab bo‘lmadi.</p>
        )}
      </details>
      <details open={offset > 0} className="mt-4">
        <summary className="cursor-pointer font-medium">
          Ochiq e’lonlarni tekshirish
        </summary>
        <p className="text-muted-foreground my-2 text-sm">
          E’lonni ochib, sababini tekshiring. Ro‘yxatdagi belgi e’lonni
          avtomatik yopmaydi.
        </p>
        {inventoryError ? (
          <p role="status">E’lonlar ro‘yxatini yuklab bo‘lmadi.</p>
        ) : (
          !rows.length && <p>Bu sahifada tekshiriladigan e’lon yo‘q.</p>
        )}
        {rows.slice(0, 20).map((r) => (
          <div key={r.job_id} className="border-border border-t py-3">
            <Link
              href={"/jobs/" + r.job_id}
              className="font-semibold underline"
            >
              {r.title}
            </Link>
            <p className="text-sm">
              {r.source_import ? "Import" : "Ish beruvchi"} · To‘liqligi{" "}
              {r.quality}/100 ·{" "}
              {r.signals.map((k) => flags[k] ?? k).join(" · ")}
            </p>
          </div>
        ))}
        <div className="flex gap-4">
          {offset > 0 && (
            <Link href={"/admin/reports?audit=" + Math.max(0, offset - 20)}>
              ← Oldingi
            </Link>
          )}
          {rows.length > 20 && (
            <Link href={"/admin/reports?audit=" + (offset + 20)}>
              Keyingi →
            </Link>
          )}
        </div>
      </details>
    </section>
  );
}

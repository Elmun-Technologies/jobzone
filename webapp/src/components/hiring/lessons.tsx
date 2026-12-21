"use client";
import { useState, useTransition } from "react";
import { useLocale } from "next-intl";
import { completeLesson } from "@/lib/actions/interviews";
const lessons = [
  {
    id: "spreadsheet",
    name: ["Excel · Yig‘indi", "Excel · Сумма", "Excel · Totals"],
    text: [
      "SUM funksiyasi oraliqdagi sonlarni qo‘shadi. A1 dan A5 gacha bo‘lgan kataklar yig‘indisini toping.",
      "SUM складывает числа в диапазоне. Как найти сумму ячеек от A1 до A5?",
      "SUM adds the numbers in a range. Which formula totals cells A1 through A5?",
    ],
    options: [["=MAX(A1:A5)"], ["=SUM(A1:A5)"], ["=COUNT(A1:A5)"]],
  },
  {
    id: "safety",
    name: [
      "Ish qidirishda xavfsizlik",
      "Безопасность поиска",
      "Safe job search",
    ],
    text: [
      "Ishga kirish uchun oldindan to‘lov so‘rash xavf belgisi. Ish beruvchi garov so‘rasa, nima qilasiz?",
      "Предоплата за трудоустройство опасна. Что делать, если требуют залог?",
      "Upfront recruitment fees are a warning sign. What if someone asks for a deposit?",
    ],
    options: [
      [
        "Pul yubormayman va shikoyat qilaman",
        "Не плачу и сообщаю о нарушении",
        "Decline and report it",
      ],
      ["Garov yuboraman", "Переведу залог", "Send money"],
      ["SMS kodni aytaman", "Назову код из СМС", "Share an SMS code"],
    ],
  },
  {
    id: "service",
    name: ["Mijoz bilan muloqot", "Работа с клиентами", "Customer service"],
    text: [
      "Muammoni eshiting, tafsilotlarni tekshiring va aniq muddat ayting. Mijoz buyurtma kechikkanini aytdi. Birinchi qadamingiz qanday?",
      "Выслушайте клиента, проверьте детали и назовите срок. Заказ опаздывает. С чего начать?",
      "Listen, verify details and give a realistic timeline. A customer reports a late order. What should you do first?",
    ],
    options: [
      [
        "Darhol yetib boradi deb va’da beraman",
        "Обещаю немедленную доставку",
        "Promise immediate delivery",
      ],
      ["Suhbatni tugataman", "Завершаю разговор", "End the call"],
      [
        "Tinglayman va buyurtmani tekshiraman",
        "Выслушаю и проверю заказ",
        "Listen and check the order",
      ],
    ],
  },
];
export function Lessons({
  completed,
}: {
  completed: { course: string; id: string; completed_at: string }[];
}) {
  const locale = useLocale(),
    lang = locale === "ru" ? 1 : locale === "en" ? 2 : 0;
  const [message, show] = useState(""),
    [busy, start] = useTransition();
  return (
    <>
      <p className="text-muted-foreground">
        {
          [
            "Har bir qisqa darsdan keyin bitta savolga javob bering. Natija faqat sizga ko‘rinadi. Sertifikat darsni tugatganingizni bildiradi, kasbiy malaka bermaydi.",
            "Ответьте на вопрос после каждого урока. Только вы видите результат. Сертификат подтверждает прохождение урока и не присваивает квалификацию.",
            "Answer one question per lesson. Your results are private. Certificates record completion only and confer no professional qualification.",
          ][lang]
        }
      </p>
      {lessons.map((l) => {
        const pass = completed.find((c) => c.course === l.id);
        return (
          <article
            className="border-border bg-card rounded-3xl border p-6"
            key={l.id}
          >
            <h2 className="text-xl font-semibold">{l.name[lang]}</h2>
            {pass ? (
              <div className="bg-primary/15 mt-3 rounded-xl p-4">
                <strong>
                  ✓ Yolla ·{" "}
                  {
                    [
                      "Dars sertifikati",
                      "Сертификат о прохождении",
                      "Lesson certificate",
                    ][lang]
                  }
                </strong>
                <p className="mt-2 text-sm">
                  {new Date(pass.completed_at).toLocaleDateString(locale, {
                    timeZone: "Asia/Tashkent",
                  })}
                </p>
                <code className="text-xs break-all">{pass.id}</code>
              </div>
            ) : (
              <>
                <p className="my-4">{l.text[lang]}</p>
                {l.options.map((o, i) => (
                  <button
                    key={i}
                    disabled={busy}
                    className="border-border hover:bg-muted mb-2 block w-full rounded-xl border p-3 text-left"
                    onClick={() =>
                      start(async () => {
                        show("");
                        try {
                          const result = await completeLesson(l.id, i + 1);
                          show(result ? "" : result === false ? l.id : "error");
                        } catch {
                          show("error");
                        }
                      })
                    }
                  >
                    {o[lang] ?? o[0]}
                  </button>
                ))}
                {message === l.id && (
                  <p role="status">
                    {
                      [
                        "Yana urinib ko‘ring",
                        "Попробуйте ещё раз",
                        "Try again",
                      ][lang]
                    }
                  </p>
                )}
              </>
            )}
          </article>
        );
      })}
      {message === "error" && (
        <p role="alert">
          {["Saqlanmadi", "Не сохранено", "Could not save"][lang]}
        </p>
      )}
    </>
  );
}

"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { inputClass } from "./resume-history";

const MAX_SKILLS = 30;

/** Skills as chips; several can be typed at once, separated by commas. */
export function SkillsInput({
  value,
  onChange,
}: {
  value: string[];
  onChange: (value: string[]) => void;
}) {
  const t = useTranslations("resume");
  const id = useId();
  const [typed, setTyped] = useState("");

  function add() {
    const known = new Set(value.map((s) => s.toLowerCase()));
    const fresh = typed
      .split(/[,;\n]/)
      .map((s) => s.replace(/\s+/g, " ").trim().slice(0, 60))
      .filter((s) => {
        const key = s.toLowerCase();
        return s && !known.has(key) && known.add(key);
      });
    if (fresh.length) onChange([...value, ...fresh].slice(0, MAX_SKILLS));
    setTyped("");
  }

  return (
    <div className="space-y-2">
      <label
        htmlFor={id}
        className="text-foreground block text-sm font-semibold"
      >
        {t("skills")}
      </label>
      {value.length > 0 ? (
        <ul className="flex flex-wrap gap-2">
          {value.map((skill) => (
            <li
              key={skill}
              className="bg-muted text-foreground flex max-w-full items-center gap-1 rounded-full py-1 pr-1 pl-3 text-sm"
            >
              <span className="truncate">{skill}</span>
              <button
                type="button"
                aria-label={t("skillsRemove", { name: skill })}
                onClick={() => onChange(value.filter((s) => s !== skill))}
                className="text-muted-foreground hover:text-foreground flex size-6 shrink-0 items-center justify-center rounded-full"
              >
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex gap-2">
        <input
          id={id}
          type="text"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          onBlur={add}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          placeholder={t("skillsHint")}
          aria-describedby={`${id}-help`}
          className={cn(inputClass, "flex-1")}
        />
        <button
          type="button"
          onClick={add}
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          {t("skillsAdd")}
        </button>
      </div>
      <p id={`${id}-help`} className="text-muted-foreground text-xs">
        {t("skillsHelp")}
      </p>
    </div>
  );
}

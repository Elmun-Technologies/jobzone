"use client";

import { X } from "lucide-react";
import { useCallback, useId, useState } from "react";

import { StatusBadge } from "@/components/admin/status-badge";
import { useModal } from "@/hooks/use-modal";
import { usePathname, useRouter } from "@/i18n/navigation";
import { adminStrings } from "@/lib/admin/strings";

const s = adminStrings.integrations;

/**
 * One integration as a compact card: what it is and whether it is connected.
 * Its settings (the key's form, the model choice) open in a dialog, so the
 * page shows every integration at a glance. [startOpen] is for the page a
 * finished action comes back to, whose result is told inside the dialog.
 */
export function IntegrationTile({
  title,
  short,
  detail,
  connected,
  icon,
  startOpen = false,
  children,
}: {
  title: string;
  short: string;
  /** What is set: a key's last characters, the bot, the model. */
  detail?: string | null;
  connected: boolean;
  icon: React.ReactNode;
  startOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(startOpen);
  const router = useRouter();
  const pathname = usePathname();
  const titleId = useId();

  const close = useCallback(() => {
    setOpen(false);
    // The result has been read: a reload must not open the dialog again.
    if (startOpen) router.replace(pathname, { scroll: false });
  }, [startOpen, router, pathname]);
  const dialogRef = useModal(open, close);

  const badge = (
    <StatusBadge tone={connected ? "ok" : "muted"}>
      {connected ? s.connected : s.notConnected}
    </StatusBadge>
  );

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="border-border bg-card hover:border-foreground/30 focus-visible:ring-ring flex h-full w-full flex-col gap-3 rounded-xl border p-4 text-left transition-colors focus-visible:ring-2 focus-visible:outline-none"
      >
        <span className="flex w-full items-center justify-between gap-2">
          <span
            aria-hidden
            className="bg-muted text-foreground flex size-9 shrink-0 items-center justify-center rounded-lg [&_svg]:size-5"
          >
            {icon}
          </span>
          {badge}
        </span>
        <span className="min-w-0">
          <span className="text-foreground block font-semibold">{title}</span>
          <span className="text-muted-foreground mt-0.5 block text-sm">
            {short}
          </span>
          {detail ? (
            <span className="text-foreground mt-1.5 block text-xs font-medium break-words">
              {detail}
            </span>
          ) : null}
        </span>
      </button>

      {open ? (
        <div className="fixed inset-0 z-[100] flex items-end justify-center sm:items-center sm:p-4">
          <button
            type="button"
            aria-hidden="true"
            tabIndex={-1}
            onClick={close}
            className="absolute inset-0 bg-black/60"
          />
          <div
            ref={dialogRef}
            role="dialog"
            tabIndex={-1}
            aria-modal="true"
            aria-labelledby={titleId}
            className="border-border bg-background relative max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-t-2xl border p-5 shadow-2xl sm:rounded-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <h2 id={titleId} className="text-foreground text-lg font-bold">
                  {title}
                </h2>
                {badge}
              </div>
              <button
                type="button"
                onClick={close}
                aria-label={s.close}
                className="text-muted-foreground hover:bg-muted -mt-1 -mr-1 rounded-full p-2"
              >
                <X className="size-5" aria-hidden />
              </button>
            </div>
            {children}
          </div>
        </div>
      ) : null}
    </>
  );
}

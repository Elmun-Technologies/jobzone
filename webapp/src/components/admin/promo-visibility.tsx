import { ConfirmSubmit } from "@/components/admin/confirm-submit";
import { StatusBadge } from "@/components/admin/status-badge";
import { setPromoPublic } from "@/lib/actions/admin/subscriptions";
import { adminStrings } from "@/lib/admin/strings";
import type { AdminPromoRow } from "@/lib/admin/types";

const s = adminStrings.subscriptions;

export function PromoVisibility({
  promo,
  locale,
  now,
}: {
  promo: AdminPromoRow;
  locale: string;
  now: number;
}) {
  const deadline = promo.validUntil ? Date.parse(promo.validUntil) : NaN;
  const expired = deadline <= now;
  const eligible = promo.isActive && deadline > now;
  return (
    <div className="min-w-36 space-y-2">
      <StatusBadge tone={promo.isPublic && eligible ? "ok" : "muted"}>
        {expired
          ? s.promoExpired
          : promo.isPublic
            ? s.promoPublic
            : s.promoPrivate}
      </StatusBadge>
      {promo.isPublic || eligible ? (
        <form action={setPromoPublic}>
          <input type="hidden" name="locale" value={locale} />
          <input type="hidden" name="code" value={promo.code} />
          <input
            type="hidden"
            name="public"
            value={promo.isPublic ? "0" : "1"}
          />
          <ConfirmSubmit
            key={promo.isPublic ? "hide" : "publish"}
            size="sm"
            variant="outline"
            confirmLabel={
              promo.isPublic ? s.promoHideConfirm : s.promoPublishConfirm
            }
          >
            {promo.isPublic ? s.promoHide : s.promoPublish}
          </ConfirmSubmit>
        </form>
      ) : (
        <p className="text-muted-foreground text-xs">{s.promoNotEligible}</p>
      )}
    </div>
  );
}

// Only reached after Standard Webhooks verification. Use Supabase's code
// unchanged and never include provider responses in logs or client errors.
export type Settings = {
  telegram: string | null;
  token?: string;
  sender?: string;
  template?: string;
};

export async function deliver(
  phone: string,
  code: string,
  route: unknown,
  cfg: Settings,
  send: typeof fetch = fetch,
): Promise<"telegram" | "sms" | null> {
  if (
    !/^\+[1-9]\d{7,14}$/.test(phone) || !/^\d{4,8}$/.test(code) ||
    (route !== "telegram" && route !== "sms")
  ) return null;
  const signal = AbortSignal.timeout(3200);
  const post = async (
    url: string,
    token: string,
    body: string | URLSearchParams,
  ) => {
    try {
      const res = await send(url, {
        method: "POST",
        redirect: "error",
        signal,
        body,
        headers: {
          Authorization: "Bearer " + token,
          ...(typeof body === "string"
            ? { "Content-Type": "application/json" }
            : {}),
        },
      });
      if (res.ok) return await res.json();
      // Telegram can return a structured rejection with an HTTP 4xx.
      // Only an explicit rejection permits another paid delivery.
      if (
        typeof body === "string" && res.status >= 400 && res.status < 500 &&
        res.status !== 408 && (await res.json())?.ok === false
      ) return { ok: false };
      return null;
    } catch {
      return null;
    }
  };
  // SMS is opt-in. Only approved Uzbek templates can be sent, to +998.
  const sms = async () => {
    if (
      !cfg.sender || !cfg.token || !cfg.template ||
      cfg.template.split("{code}").length !== 2 || !/^\+998\d{9}$/.test(phone)
    ) return null;
    const res = await post(
      "https://notify.eskiz.uz/api/message/sms/send",
      cfg.token,
      new URLSearchParams({
        mobile_phone: phone.slice(1),
        from: cfg.sender,
        message: cfg.template.replace("{code}", code),
      }),
    );
    return res?.id &&
        ["waiting", "queued", "success", "sent"].includes(
          String(res.status).toLowerCase(),
        )
      ? "sms" as const
      : null;
  };
  if (
    route === "sms" && cfg.token && cfg.sender && cfg.template &&
    phone.startsWith("+998")
  ) return sms();
  if (!cfg.telegram) return sms();
  const base = "https://gatewayapi.telegram.org/";
  const ability = await post(
    base + "checkSendAbility",
    cfg.telegram,
    JSON.stringify({ phone_number: phone }),
  );
  if (!ability?.ok || !ability.result?.request_id) return sms();
  const result = await post(
    base + "sendVerificationMessage",
    cfg.telegram,
    JSON.stringify({
      phone_number: phone,
      request_id: ability.result.request_id,
      code,
    }),
  );
  // Timeout after send is ambiguous. Avoid two paid sends for a single request.
  if (result?.ok === false) return sms();
  return result?.ok === true && result.result?.request_id ? "telegram" : null;
}

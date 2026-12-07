// channel-routing.ts — which Yolla Telegram channels a vacancy is posted to.
//
// The network (0101) has three kinds of channel, told apart by which keys a
// `telegram_channels` row sets:
//   category_id null + region null → the main channel (every vacancy)
//   category_id set  + region null → a trade channel (every vacancy of it)
//   category_id null + region set  → a region channel (every vacancy in it)
//   category_id set  + region set  → a trade + region pair (0058)
//
// A vacancy goes to the main channel, to its trade (the exact pair when one
// exists, else the trade-wide channel — the 0058 rule) and to its region.
// A chat id that matches more than once is posted to once.

export interface ChannelRow {
  chat_id: string;
  category_id: string | null;
  region: string | null;
}

export function channelsForJob(
  rows: readonly ChannelRow[],
  job: { category_id: string | null; region: string | null },
): ChannelRow[] {
  const main = rows.filter((c) => c.category_id === null && c.region === null);
  const trade = job.category_id
    ? rows.filter((c) => c.category_id === job.category_id)
    : [];
  const exact = trade.filter((c) => c.region !== null && c.region === job.region);
  const tradeTarget = exact.length > 0 ? exact : trade.filter((c) => c.region === null);
  const region = job.region
    ? rows.filter((c) => c.category_id === null && c.region === job.region)
    : [];

  const seen = new Set<string>();
  const out: ChannelRow[] = [];
  for (const c of [...main, ...tradeTarget, ...region]) {
    if (seen.has(c.chat_id)) continue;
    seen.add(c.chat_id);
    out.push(c);
  }
  return out;
}

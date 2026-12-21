import 'dart:math' as math;

/// "Siz uchun" — the personal, rotating feed. Pure maths, mirrored line for
/// line by `webapp/src/lib/for-you.ts`; both are tested on the same fixtures
/// so the two apps rank alike.
///
/// score = 3.0·interest(category) + 2.0·proximity + 1.5·freshness
///       + 1.0·salaryShown − 2.0·shownRecently
///
/// The order is then drawn with Gumbel-top-k: each job's key is
/// `score / T + Gumbel(seed, id)`. A new seed per visit reshuffles the feed
/// while the strongest matches still tend to lead. Prefer alternatives to
/// the last draw, varying employers and categories when supply permits.
abstract final class ForYou {
  static const double wInterest = 3.0;
  static const double wProximity = 2.0;
  static const double wFresh = 1.5;
  static const double wSalary = 1.0;
  static const double wSeen = 2.0;

  /// Interest event weights.
  static const double view = 1;
  static const double save = 3;
  static const double apply = 5;
  static const double dismiss = -4;

  /// Interest halves every 14 days without new signals.
  static const double halfLifeDays = 14;

  /// Proximity: 1 at the door, ½ at 5 km.
  static const double proximityKm = 5;

  /// Freshness decays with this time constant (hours).
  static const double freshHours = 72;

  /// Gumbel temperature: lower = steadier order, higher = more rotation.
  static const double temperature = 1.0;

  /// Head of the feed where the per-category cap applies.
  static const int head = 6;
  static const int perCategoryInHead = 2;

  /// How many past visits' heads count as "shown recently".
  static const int seenVisits = 3;
}

/// One category's accumulated interest: [weight] as of [atMs].
class InterestEntry {
  const InterestEntry(this.weight, this.atMs);
  final double weight;
  final int atMs;

  /// The weight decayed to [nowMs].
  double at(int nowMs) {
    final days = (nowMs - atMs) / 86400000;
    if (days <= 0) return weight;
    return weight * math.pow(0.5, days / ForYou.halfLifeDays);
  }
}

/// Adds an event of [delta] to [entry], decaying the old weight first.
InterestEntry bumpInterest(InterestEntry? entry, double delta, int nowMs) =>
    InterestEntry((entry?.at(nowMs) ?? 0) + delta, nowMs);

/// What the ranker needs to know about a job.
class ForYouItem {
  const ForYouItem({
    required this.id,
    this.category,
    this.companyKey,
    this.km,
    this.postedAt,
    this.hasSalary = false,
  });
  final String id;
  final String? category;
  final String? companyKey;

  /// Distance from home, or null when unknown.
  final double? km;
  final DateTime? postedAt;
  final bool hasSalary;
}

/// The deterministic score (no randomness).
double forYouScore(
  ForYouItem item, {
  required Map<String, InterestEntry> interests,
  required Set<String> seen,
  required int nowMs,
}) {
  final w = item.category == null
      ? 0.0
      : interests[item.category]?.at(nowMs) ?? 0.0;
  final interest = _tanh(w / 5);
  final proximity = item.km == null
      ? 0.0
      : 1 / (1 + item.km! / ForYou.proximityKm);
  final ageHours = item.postedAt == null
      ? 1e9
      : math.max(0, nowMs - item.postedAt!.millisecondsSinceEpoch) / 3600000;
  final fresh = math.exp(-ageHours / ForYou.freshHours);
  return ForYou.wInterest * interest +
      ForYou.wProximity * proximity +
      ForYou.wFresh * fresh +
      ForYou.wSalary * (item.hasSalary ? 1 : 0) -
      ForYou.wSeen * (seen.contains(item.id) ? 1 : 0);
}

double _tanh(double x) {
  final e = math.exp(2 * x);
  return (e - 1) / (e + 1);
}

/// FNV-1a (32-bit) of `"$seed:$id"` → a uniform in (0, 1). Identical in TS.
double seededUniform(int seed, String id) {
  var h = 0x811c9dc5;
  for (final c in '$seed:$id'.codeUnits) {
    h = (h ^ c) & 0xffffffff;
    h = _mul32(h, 0x01000193);
  }
  return (h + 0.5) / 4294967296;
}

/// `a · b mod 2³²` without exceeding 2⁵³ — exact on the web build too, where
/// Dart ints are JS doubles (the TS twin uses `Math.imul`).
int _mul32(int a, int b) {
  final lo = (a & 0xffff) * b;
  final hi = (((a >> 16) & 0xffff) * b) % 65536;
  return (lo + hi * 65536) % 4294967296;
}

/// Prefer fresh choices to [previous], the immediately preceding carousel.
/// [seen] also penalizes jobs shown on earlier visits. Scarce categories and
/// tiny markets can still fill the carousel without duplicating any id.
List<String> rankForYou(
  List<ForYouItem> items, {
  required int seed,
  required Map<String, InterestEntry> interests,
  required Set<String> seen,
  Set<String> previous = const {},
  required int nowMs,
}) {
  final unique = <String>{};
  final keyed =
      [
        for (final (index, item) in items.indexed)
          if (unique.add(item.id))
            (
              item: item,
              index: index,
              repeat: previous.contains(item.id),
              score:
                  forYouScore(
                        item,
                        interests: interests,
                        seen: seen,
                        nowMs: nowMs,
                      ) /
                      ForYou.temperature -
                  math.log(-math.log(seededUniform(seed, item.id))),
            ),
      ]..sort((a, b) {
        if (a.repeat != b.repeat) return a.repeat ? 1 : -1;
        final byScore = b.score.compareTo(a.score);
        // Dart's List.sort is not stable. Preserve the input order on ties,
        // matching JavaScript's stable Array.sort.
        return byScore == 0 ? a.index.compareTo(b.index) : byScore;
      });

  final selected = <String>{};
  final categories = <String, int>{};
  final companies = <String>{};
  void fill({
    bool varyCompany = false,
    bool varyTrade = false,
    bool allowRepeat = false,
  }) {
    for (final row in keyed) {
      if (selected.length >= ForYou.head) break;
      final item = row.item;
      if (selected.contains(item.id) || (!allowRepeat && row.repeat)) continue;
      final category = item.category?.trim() ?? '';
      final company = item.companyKey?.trim() ?? '';
      final count = categories[category] ?? 0;
      if (varyTrade &&
          category.isNotEmpty &&
          count >= ForYou.perCategoryInHead) {
        continue;
      }
      if (varyCompany && company.isNotEmpty && companies.contains(company)) {
        continue;
      }
      selected.add(item.id);
      categories[category] = count + 1;
      companies.add(company);
    }
  }

  fill(varyCompany: true, varyTrade: true);
  fill(varyTrade: true);
  fill();
  fill(allowRepeat: true);
  return [
    ...selected,
    for (final row in keyed)
      if (!selected.contains(row.item.id)) row.item.id,
  ];
}

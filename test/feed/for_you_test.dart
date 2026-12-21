import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/features/feed/domain/for_you.dart';

// Same fixtures and expected orders as webapp/tests/for-you.test.ts — the two
// apps must rank identically.
void main() {
  final now = DateTime.utc(2026, 12, 6, 12);
  final nowMs = now.millisecondsSinceEpoch;
  DateTime ago(int h) => now.subtract(Duration(hours: h));
  final items = [
    ForYouItem(
      id: 'a',
      category: 'Haydovchi',
      km: 1,
      postedAt: ago(2),
      hasSalary: true,
    ),
    ForYouItem(
      id: 'b',
      category: 'Haydovchi',
      km: 12,
      postedAt: ago(50),
      hasSalary: true,
    ),
    ForYouItem(id: 'c', category: 'Haydovchi', km: 3, postedAt: ago(10)),
    ForYouItem(
      id: 'd',
      category: 'Oshpaz',
      km: 2,
      postedAt: ago(5),
      hasSalary: true,
    ),
    ForYouItem(id: 'e', category: 'Oshpaz', postedAt: ago(100)),
    ForYouItem(
      id: 'f',
      category: 'Qurilish',
      km: 25,
      postedAt: ago(1),
      hasSalary: true,
    ),
    ForYouItem(id: 'g', km: 4, postedAt: ago(30)),
    ForYouItem(
      id: 'h',
      category: 'Sotuvchi',
      km: 6,
      postedAt: ago(3),
      hasSalary: true,
    ),
  ];
  final interests = {
    'Haydovchi': InterestEntry(8, nowMs - 2 * 86400000),
    'Oshpaz': InterestEntry(-4, nowMs),
  };
  String rank(int seed) => rankForYou(
    items,
    seed: seed,
    interests: interests,
    seen: {'a'},
    nowMs: nowMs,
  ).join();

  test('hash is stable across platforms', () {
    expect(seededUniform(7, 'job-42'), 0.9783802713500336);
  });

  test('ranks the shared fixture identically to the web', () {
    expect(rank(1), 'cbhfgdae');
    expect(rank(3), 'cbfdheag');
  });

  test('different visits can reorder', () {
    expect({for (var s = 1; s <= 8; s++) rank(s)}.length, greaterThan(1));
  });

  test('caps a category at two in the head', () {
    final head = rank(1).substring(0, 6).split('');
    expect(head.where('abc'.contains).length, lessThanOrEqualTo(2));
  });

  test('deduplicates and spreads the first six across employers', () {
    final varied = [
      for (var i = 0; i < 8; i++)
        ForYouItem(id: 'job-$i', companyKey: i < 3 ? ' same ' : 'co-$i'),
      const ForYouItem(id: 'job-0', companyKey: 'other'),
    ];
    final ids = rankForYou(
      varied,
      seed: 1,
      interests: const {},
      seen: const {},
      nowMs: nowMs,
    );
    expect(ids, hasLength(8));
    expect(ids.toSet(), hasLength(8));
    expect(
      ids.take(6).where({'job-0', 'job-1', 'job-2'}.contains),
      hasLength(1),
    );
  });

  test('fresh alternatives fill first, even in a one-trade market', () {
    final options = [
      for (var i = 0; i < 8; i++)
        ForYouItem(id: 'job-$i', category: 'Trade', companyKey: 'Same'),
    ];
    const previous = {'job-0', 'job-1', 'job-2', 'job-3'};
    final ids = rankForYou(
      options,
      seed: 7,
      interests: const {},
      seen: const {},
      previous: previous,
      nowMs: nowMs,
    );
    expect(ids.take(4).where(previous.contains), isEmpty);
    expect(ids.skip(4).toSet(), previous);
    expect(ids, hasLength(8));
  });

  test('interest decays by half in 14 days', () {
    final e = InterestEntry(4, nowMs);
    expect(e.at(nowMs + 14 * 86400000), closeTo(2, 1e-9));
    expect(bumpInterest(e, 3, nowMs).weight, 7);
  });

  test('seen recently and far away score lower', () {
    final base = ForYouItem(id: 'x', category: 'Oshpaz', km: 1, postedAt: now);
    double s(ForYouItem i, Set<String> seen) =>
        forYouScore(i, interests: const {}, seen: seen, nowMs: nowMs);
    expect(s(base, {'x'}), lessThan(s(base, {})));
    final far = ForYouItem(id: 'x', category: 'Oshpaz', km: 30, postedAt: now);
    expect(s(far, {}), lessThan(s(base, {})));
  });
}

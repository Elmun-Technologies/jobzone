/// A saved search and its matching alerts share one pay-period scope.
/// Older records without an explicit daily opt-in stay in general search.
class SavedSearch {
  const SavedSearch({
    required this.id,
    required this.name,
    this.keywords,
    this.city,
    this.dailyPay = false,
    this.createdAt,
  });

  final String id;
  final String name;
  final String? keywords;
  final String? city;
  final bool dailyPay;
  final DateTime? createdAt;

  factory SavedSearch.fromMap(Map<String, dynamic> m) {
    final created = m['created_at'];
    return SavedSearch(
      id: m['id'] as String,
      name: (m['name'] ?? '') as String,
      keywords: m['keywords'] as String?,
      city: m['city'] as String?,
      dailyPay: m['daily_pay'] == true,
      createdAt: created is String ? DateTime.tryParse(created) : null,
    );
  }
}

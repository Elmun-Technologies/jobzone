import '../../../core/utils/search_term.dart';
import '../../jobs/domain/job.dart';

String searchLabel(String raw) => raw.trim().replaceAll(RegExp(r'\s+'), ' ');

String searchKey(String raw) => foldJobSearch(searchLabel(raw));

enum SuggestionKind { history, title, company }

typedef SearchSuggestion = ({String text, SuggestionKind kind});

/// Use only the user's own history and the loaded catalog. Prefix matches
/// lead, then matches elsewhere in a name. Never suggest the exact input.
List<SearchSuggestion> searchSuggestions({
  required String query,
  required List<String> history,
  required List<Job> jobs,
}) {
  final needle = searchKey(query);
  final seen = {needle, ''};
  final prefixes = <SearchSuggestion>[];
  final others = <SearchSuggestion>[];

  void offer(String raw, SuggestionKind kind) {
    final label = searchLabel(raw);
    final key = searchKey(label);
    if (!seen.add(key) || !key.contains(needle)) return;
    (key.startsWith(needle) ? prefixes : others).add((text: label, kind: kind));
  }

  if (needle.isNotEmpty) {
    for (final text in history) {
      offer(text, SuggestionKind.history);
    }
  } else {
    seen.addAll(history.map(searchKey));
  }
  for (final job in jobs) {
    if (job.status != 'open') continue;
    offer(job.title, SuggestionKind.title);
    if (needle.isNotEmpty) offer(job.companyName, SuggestionKind.company);
  }
  return [...prefixes, ...others].take(needle.isEmpty ? 6 : 4).toList();
}

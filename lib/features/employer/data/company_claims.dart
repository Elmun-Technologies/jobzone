import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/config/env.dart';
import '../../../core/supabase/supabase_providers.dart';

class ClaimCompany {
  const ClaimCompany({
    required this.id,
    required this.name,
    required this.claimable,
    required this.exact,
    this.headquarters,
    this.website,
  });

  final String id;
  final String name;
  final bool claimable;
  final bool exact;
  final String? headquarters;
  final String? website;

  factory ClaimCompany.fromMap(Map<String, dynamic> row) => ClaimCompany(
    id: row['id'] as String,
    name: row['name'] as String,
    claimable: row['claimable'] == true,
    exact: row['exact_match'] == true,
    headquarters: row['headquarters'] as String?,
    website: row['website'] as String?,
  );
}

enum ClaimStatus { pending, approved, rejected, cancelled, superseded }

class CompanyClaim {
  const CompanyClaim({
    required this.id,
    required this.companyId,
    required this.name,
    required this.status,
    this.reason,
  });

  final String id;
  final String companyId;
  final String name;
  final ClaimStatus status;
  final String? reason;

  factory CompanyClaim.fromMap(Map<String, dynamic> row) => CompanyClaim(
    id: row['id'] as String,
    companyId: row['company_id'] as String,
    name: row['company_name'] as String,
    status: ClaimStatus.values.byName(row['status'] as String),
    reason: row['status'] == 'rejected' ? row['reason'] as String? : null,
  );
}

/// The signed-in identity is supplied by Supabase. Requests never set the
/// owner, verification badge, account role or review decision.
class CompanyClaims {
  CompanyClaims(this._ref);
  final Ref _ref;

  Future<bool> claimable(String id) async {
    if (!Env.hasSupabase) return false;
    return _ref
        .read(supabaseClientProvider)
        .rpc<bool>('is_company_claimable', params: {'p_company_id': id});
  }

  Future<List<ClaimCompany>> find({String? name, String? id}) async {
    if (!Env.hasSupabase) return const [];
    final rows = await _ref
        .read(supabaseClientProvider)
        .rpc<List>(
          'find_claim_companies',
          params: {'p_name': ?name, 'p_company_id': ?id},
        );
    return rows.cast<Map<String, dynamic>>().map(ClaimCompany.fromMap).toList();
  }

  Future<CompanyClaim?> latest() async {
    if (!Env.hasSupabase) return null;
    final rows = await _ref
        .read(supabaseClientProvider)
        .rpc<List>('my_company_claims');
    return rows.isEmpty
        ? null
        : CompanyClaim.fromMap(rows.first as Map<String, dynamic>);
  }

  Future<void> request({
    required String companyId,
    required String position,
    required String contact,
    required String evidence,
  }) async {
    await _ref
        .read(supabaseClientProvider)
        .rpc<String>(
          'request_company_claim',
          params: {
            'p_company_id': companyId,
            'p_position': position.trim(),
            'p_contact': contact.trim(),
            'p_evidence': evidence.trim(),
          },
        );
  }

  Future<void> cancel(String id) async {
    await _ref
        .read(supabaseClientProvider)
        .rpc<void>('cancel_company_claim', params: {'p_claim_id': id});
  }
}

final companyClaimsProvider = Provider<CompanyClaims>(CompanyClaims.new);

final latestCompanyClaimProvider = FutureProvider.autoDispose<CompanyClaim?>((
  ref,
) {
  ref.watch(currentUserIdProvider);
  return ref.watch(companyClaimsProvider).latest();
});

final claimCompanyByIdProvider = FutureProvider.autoDispose
    .family<ClaimCompany?, String>((ref, id) async {
      ref.watch(currentUserIdProvider);
      final companies = await ref.watch(companyClaimsProvider).find(id: id);
      return companies
          .where((company) => company.id == id && company.claimable)
          .firstOrNull;
    });

final canClaimCompanyProvider = FutureProvider.autoDispose.family<bool, String>(
  (ref, id) {
    return ref.watch(companyClaimsProvider).claimable(id);
  },
);

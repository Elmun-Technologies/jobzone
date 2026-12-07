import 'dart:typed_data';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart' show FileOptions;

import '../../../core/config/env.dart';
import '../../../core/supabase/supabase_providers.dart';
import '../../companies/domain/company.dart';
import 'employer_jobs_repository.dart' show NoCompanyError;
import 'mock_employer.dart';

/// Write-side companion to [CompaniesRepository]: lets an employer create and
/// manage their own company (`owner_id = auth.uid()`; RLS permits owner CRUD).
/// Falls back to an in-memory store when no backend is configured so the flow
/// is demoable and unit-testable offline.
class CompanyAdminRepository {
  CompanyAdminRepository(this._ref);

  final Ref _ref;

  bool get _live => Env.hasSupabase;

  /// The company owned by the current employer, if any.
  Future<Company?> myCompany() async {
    if (!_live) return mockEmployer.company;
    final client = _ref.read(supabaseClientProvider);
    final uid = client.auth.currentUser?.id;
    if (uid == null) return null;
    final row = await client
        .from('companies')
        .select()
        .eq('owner_id', uid)
        .limit(1)
        .maybeSingle();
    return row == null ? null : Company.fromMap(row);
  }

  /// Creates the employer's company and returns it.
  Future<Company> createCompany({
    required String name,
    String? industry,
    String? size,
    String? about,
    String? website,
    String? headquarters,
  }) async {
    final trimmedName = name.trim();
    if (trimmedName.isEmpty) {
      throw ArgumentError.value(name, 'name', 'Company name is required');
    }
    if (!_live) {
      final company = Company(
        id: MockEmployer.companyId,
        name: trimmedName,
        industry: industry,
        size: size,
        about: about,
        website: website,
        headquarters: headquarters,
      );
      mockEmployer.company = company;
      return company;
    }
    final client = _ref.read(supabaseClientProvider);
    final uid = client.auth.currentUser?.id;
    if (uid == null) throw StateError('Not authenticated');
    // Idempotent: a second create for the same owner would brick the employer
    // area (myCompany() then sees two rows). Return the existing one instead;
    // a unique index on owner_id (migration 0028) enforces this server-side too.
    final existing = await myCompany();
    if (existing != null) return existing;
    final row = await client
        .from('companies')
        .insert({
          'name': trimmedName,
          'slug': _slugify(trimmedName),
          'owner_id': uid,
          if (industry != null && industry.trim().isNotEmpty)
            'industry': industry.trim(),
          if (size != null && size.trim().isNotEmpty) 'size': size.trim(),
          if (about != null && about.trim().isNotEmpty) 'about': about.trim(),
          if (website != null && website.trim().isNotEmpty)
            'website': website.trim(),
          if (headquarters != null && headquarters.trim().isNotEmpty)
            'headquarters': headquarters.trim(),
        })
        .select()
        .single();
    // Flip account role to employer so web + mobile role checks stay consistent.
    await client.from('profiles').update({'role': 'employer'}).eq('id', uid);
    return Company.fromMap(row);
  }

  /// Updates the employer's company profile and returns the new value.
  Future<Company> updateCompany(Company company) async {
    final trimmedName = company.name.trim();
    if (trimmedName.isEmpty) {
      throw ArgumentError.value(
        company.name,
        'name',
        'Company name is required',
      );
    }
    if (!_live) {
      mockEmployer.company = company;
      return company;
    }
    final client = _ref.read(supabaseClientProvider);
    final uid = client.auth.currentUser?.id;
    if (uid == null) throw StateError('Not authenticated');
    final row = await client
        .from('companies')
        .update({
          'name': trimmedName,
          'industry': company.industry,
          'size': company.size,
          'about': company.about,
          'website': company.website,
          'headquarters': company.headquarters,
        })
        .eq('id', company.id)
        .eq('owner_id', uid)
        .select()
        .single();
    return Company.fromMap(row);
  }

  // ── Media (logo + gallery, `company-media/<company id>/…`) ─────────────────

  /// Uploads a photo picked on the phone under the company's folder of the
  /// public `company-media` bucket (only the owner may write there — 0103)
  /// and returns its public URL.
  Future<String> _uploadImage(
    String companyId,
    String kind,
    Uint8List bytes,
  ) async {
    final storage = _ref.read(supabaseClientProvider).storage;
    final path =
        '$companyId/${kind}_${DateTime.now().millisecondsSinceEpoch}.jpg';
    await storage
        .from(_mediaBucket)
        .uploadBinary(
          path,
          bytes,
          fileOptions: const FileOptions(contentType: 'image/jpeg'),
        );
    return storage.from(_mediaBucket).getPublicUrl(path);
  }

  /// The object path of a URL this repository uploaded, or null for any
  /// other URL (a link pasted on the web, an older picsum seed…).
  static String? _mediaPath(String url) {
    const marker = '/storage/v1/object/public/$_mediaBucket/';
    final i = url.indexOf(marker);
    return i < 0 ? null : Uri.decodeComponent(url.substring(i + marker.length));
  }

  static const _mediaBucket = 'company-media';

  /// Replaces the company logo with [bytes] and returns the updated company.
  /// The previous logo file, when it is ours, is removed afterwards.
  Future<Company> setLogo(Uint8List bytes) async {
    final company = await myCompany();
    if (company == null) throw const NoCompanyError();
    if (!_live) {
      final updated = company.copyWith(
        logoUrl: 'memory://logo-${DateTime.now().millisecondsSinceEpoch}',
      );
      mockEmployer.company = updated;
      return updated;
    }
    final url = await _uploadImage(company.id, 'logo', bytes);
    final row = await _ref
        .read(supabaseClientProvider)
        .from('companies')
        .update({'logo_url': url})
        .eq('id', company.id)
        .select()
        .single();
    final old = company.logoUrl == null ? null : _mediaPath(company.logoUrl!);
    if (old != null) await _removeObject(old);
    return Company.fromMap(row);
  }

  /// Best effort: a leftover file is harmless, a failed cleanup must not undo
  /// what the person just saved.
  Future<void> _removeObject(String path) async {
    try {
      await _ref.read(supabaseClientProvider).storage.from(_mediaBucket).remove(
        [path],
      );
    } catch (_) {}
  }

  // ── People (team / recruiters) ─────────────────────────────────────────────

  Future<List<CompanyPerson>> people() async {
    if (!_live) return [...mockEmployer.people];
    final client = _ref.read(supabaseClientProvider);
    final company = await myCompany();
    if (company == null) return const [];
    final rows = await client
        .from('company_people')
        .select()
        .eq('company_id', company.id)
        .order('is_recruiter', ascending: false);
    return (rows as List)
        .map((e) => CompanyPerson.fromMap(e as Map<String, dynamic>))
        .toList();
  }

  Future<void> addPerson({
    required String name,
    String? title,
    bool isRecruiter = false,
  }) async {
    if (!_live) {
      mockEmployer.people.add(
        CompanyPerson(
          id: 'mp-${DateTime.now().millisecondsSinceEpoch}',
          name: name,
          title: title,
          isRecruiter: isRecruiter,
        ),
      );
      return;
    }
    final company = await myCompany();
    if (company == null) throw const NoCompanyError();
    await _ref.read(supabaseClientProvider).from('company_people').insert({
      'company_id': company.id,
      'name': name,
      'is_recruiter': isRecruiter,
      if (title != null && title.isNotEmpty) 'title': title,
    });
  }

  Future<void> removePerson(String id) async {
    if (!_live) {
      mockEmployer.people.removeWhere((p) => p.id == id);
      return;
    }
    final company = await myCompany();
    if (company == null) throw const NoCompanyError();
    await _ref
        .read(supabaseClientProvider)
        .from('company_people')
        .delete()
        .eq('id', id)
        .eq('company_id', company.id);
  }

  // ── Gallery ────────────────────────────────────────────────────────────────

  Future<List<GalleryItem>> gallery() async {
    if (!_live) return [...mockEmployer.gallery];
    final client = _ref.read(supabaseClientProvider);
    final company = await myCompany();
    if (company == null) return const [];
    final rows = await client
        .from('company_gallery')
        .select()
        .eq('company_id', company.id)
        .order('sort_order');
    return (rows as List)
        .map((e) => GalleryItem.fromMap(e as Map<String, dynamic>))
        .toList();
  }

  /// Adds a photo taken or picked on the phone to the company gallery.
  Future<void> addGalleryPhoto({
    required Uint8List bytes,
    String? caption,
  }) async {
    if (!_live) {
      mockEmployer.gallery.add(
        GalleryItem(
          id: 'mg-${DateTime.now().millisecondsSinceEpoch}',
          mediaUrl: 'memory://gallery-${mockEmployer.gallery.length}',
          caption: caption,
        ),
      );
      return;
    }
    final company = await myCompany();
    if (company == null) throw const NoCompanyError();
    final url = await _uploadImage(company.id, 'gallery', bytes);
    try {
      await _ref.read(supabaseClientProvider).from('company_gallery').insert({
        'company_id': company.id,
        'media_url': url,
        'media_type': 'image',
        if (caption != null && caption.isNotEmpty) 'caption': caption,
      });
    } catch (_) {
      // Don't leave an orphan file behind a row that was never written.
      final path = _mediaPath(url);
      if (path != null) await _removeObject(path);
      rethrow;
    }
  }

  Future<void> removeGalleryItem(String id) async {
    if (!_live) {
      mockEmployer.gallery.removeWhere((g) => g.id == id);
      return;
    }
    final company = await myCompany();
    if (company == null) throw const NoCompanyError();
    final removed = await _ref
        .read(supabaseClientProvider)
        .from('company_gallery')
        .delete()
        .eq('id', id)
        .eq('company_id', company.id)
        .select('media_url');
    for (final r in removed) {
      final path = _mediaPath(r['media_url'] as String? ?? '');
      if (path != null) await _removeObject(path);
    }
  }

  /// Lowercased, hyphenated name plus a short timestamp suffix so the unique
  /// `companies.slug` constraint never collides.
  String _slugify(String name) {
    final base = name
        .toLowerCase()
        .replaceAll(RegExp(r'[^a-z0-9]+'), '-')
        .replaceAll(RegExp(r'^-+|-+$'), '');
    final suffix = DateTime.now().millisecondsSinceEpoch.toRadixString(36);
    return base.isEmpty ? 'company-$suffix' : '$base-$suffix';
  }
}

final companyAdminRepositoryProvider = Provider<CompanyAdminRepository>(
  (ref) => CompanyAdminRepository(ref),
);

/// The current employer's company (null until create-company onboarding runs).
final myCompanyProvider = FutureProvider<Company?>(
  (ref) => ref.read(companyAdminRepositoryProvider).myCompany(),
);

/// The employer's team / recruiters.
final companyPeopleAdminProvider = FutureProvider<List<CompanyPerson>>(
  (ref) => ref.read(companyAdminRepositoryProvider).people(),
);

/// The employer's company gallery.
final companyGalleryAdminProvider = FutureProvider<List<GalleryItem>>(
  (ref) => ref.read(companyAdminRepositoryProvider).gallery(),
);

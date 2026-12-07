import 'dart:typed_data';

import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';

import '../../../../../design_system/design_system.dart';
import '../../../../../localization/l10n_extension.dart';
import '../../../../../shared/widgets/snackbars.dart';
import '../../../../companies/domain/company.dart';
import '../../../data/company_admin_repository.dart';

/// Asks where the photo comes from (gallery or camera), then picks it.
/// Returns null when the person backs out.
Future<Uint8List?> pickCompanyPhoto(
  BuildContext context, {
  required double maxWidth,
}) async {
  final l = context.l10n;
  final source = await showModalBottomSheet<ImageSource>(
    context: context,
    showDragHandle: true,
    builder: (ctx) => SafeArea(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          ListTile(
            leading: const Icon(Icons.photo_library_outlined),
            title: Text(l.photoFromGallery),
            onTap: () => Navigator.pop(ctx, ImageSource.gallery),
          ),
          ListTile(
            leading: const Icon(Icons.photo_camera_outlined),
            title: Text(l.photoFromCamera),
            onTap: () => Navigator.pop(ctx, ImageSource.camera),
          ),
          const SizedBox(height: AppSpacing.sm),
        ],
      ),
    ),
  );
  if (source == null) return null;
  // imageQuality makes the picker re-encode to JPEG (HEIC on iPhones too),
  // which is what the upload declares.
  final picked = await ImagePicker().pickImage(
    source: source,
    maxWidth: maxWidth,
    imageQuality: 85,
  );
  return picked?.readAsBytes();
}

/// The company logo as a square tile with a camera badge: tapping it picks a
/// photo and saves it as the logo straight away.
class CompanyLogoPicker extends ConsumerStatefulWidget {
  const CompanyLogoPicker({super.key, required this.company});

  final Company company;

  @override
  ConsumerState<CompanyLogoPicker> createState() => _CompanyLogoPickerState();
}

class _CompanyLogoPickerState extends ConsumerState<CompanyLogoPicker> {
  bool _uploading = false;
  String? _url;

  Future<void> _change() async {
    final bytes = await pickCompanyPhoto(context, maxWidth: 512);
    if (bytes == null || !mounted) return;
    setState(() => _uploading = true);
    try {
      final updated = await ref
          .read(companyAdminRepositoryProvider)
          .setLogo(bytes);
      ref.invalidate(myCompanyProvider);
      if (!mounted) return;
      setState(() => _url = updated.logoUrl);
      showInfoSnack(context, context.l10n.logoUpdatedToast);
    } catch (e) {
      if (mounted) showErrorSnack(context, localizedError(context, e));
    } finally {
      if (mounted) setState(() => _uploading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    final url = _url ?? widget.company.logoUrl;
    return Semantics(
      button: true,
      label: l.logoChangeHint,
      child: InkWell(
        onTap: _uploading ? null : _change,
        borderRadius: BorderRadius.circular(AppRadius.md),
        child: Row(
          children: [
            Stack(
              clipBehavior: Clip.none,
              children: [
                CompanyLogoTile(name: widget.company.name, url: url, size: 72),
                if (_uploading)
                  Positioned.fill(
                    child: Container(
                      decoration: BoxDecoration(
                        color: Colors.black45,
                        borderRadius: BorderRadius.circular(AppRadius.md),
                      ),
                      alignment: Alignment.center,
                      child: const SizedBox.square(
                        dimension: 24,
                        child: CircularProgressIndicator(
                          strokeWidth: 2.5,
                          color: Colors.white,
                        ),
                      ),
                    ),
                  ),
                Positioned(
                  right: -6,
                  bottom: -6,
                  child: Container(
                    padding: const EdgeInsets.all(6),
                    decoration: BoxDecoration(
                      color: colors.primary,
                      shape: BoxShape.circle,
                      border: Border.all(color: colors.background, width: 2),
                    ),
                    child: Icon(
                      Icons.photo_camera_rounded,
                      size: 16,
                      color: colors.onPrimary,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(width: AppSpacing.lg),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(l.logoLabel, style: context.text.labelLarge),
                  const SizedBox(height: AppSpacing.xxs),
                  Text(
                    l.empStartLogoWhy,
                    style: context.text.bodySmall?.copyWith(
                      color: colors.textSecondary,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// A company's logo, or its first letter on the brand colour when it has none
/// (or the image cannot be loaded).
class CompanyLogoTile extends StatelessWidget {
  const CompanyLogoTile({
    super.key,
    required this.name,
    this.url,
    this.size = 64,
  });

  final String name;
  final String? url;
  final double size;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    final letter = name.trim().isEmpty
        ? '?'
        : name.trim().substring(0, 1).toUpperCase();
    final fallback = Container(
      width: size,
      height: size,
      alignment: Alignment.center,
      color: colors.primary,
      child: Text(
        letter,
        style: context.text.headlineSmall?.copyWith(
          color: colors.onPrimary,
          fontWeight: FontWeight.w800,
        ),
      ),
    );
    final u = url;
    return ClipRRect(
      borderRadius: BorderRadius.circular(AppRadius.md),
      child: u == null || !u.startsWith('http')
          ? fallback
          : CachedNetworkImage(
              imageUrl: u,
              width: size,
              height: size,
              fit: BoxFit.cover,
              placeholder: (_, _) => ColoredBox(
                color: colors.surfaceVariant,
                child: SizedBox.square(dimension: size),
              ),
              errorWidget: (_, _, _) => fallback,
            ),
    );
  }
}

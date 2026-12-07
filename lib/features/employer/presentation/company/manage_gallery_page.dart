import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../design_system/design_system.dart';
import '../../../../localization/l10n_extension.dart';
import '../../../../shared/widgets/snackbars.dart';
import '../../../companies/domain/company.dart';
import '../../data/company_admin_repository.dart';
import 'widgets/company_logo_picker.dart';

/// Manage the company gallery: a grid of images with add / remove.
class ManageGalleryPage extends ConsumerWidget {
  const ManageGalleryPage({super.key});

  Future<void> _add(BuildContext context, WidgetRef ref) async {
    final added = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(AppRadius.xl)),
      ),
      builder: (_) => const _AddGallerySheet(),
    );
    if (added == true) ref.invalidate(companyGalleryAdminProvider);
  }

  Future<void> _remove(BuildContext context, WidgetRef ref, String id) async {
    final l = context.l10n;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(l.confirmRemoveTitle),
        content: Text(l.confirmRemoveGalleryBody),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: Text(l.cancel),
          ),
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(true),
            child: Text(l.remove),
          ),
        ],
      ),
    );
    if (confirmed != true || !context.mounted) return;
    try {
      await ref.read(companyAdminRepositoryProvider).removeGalleryItem(id);
      ref.invalidate(companyGalleryAdminProvider);
    } catch (e) {
      if (context.mounted) showErrorSnack(context, localizedError(context, e));
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final company = ref.watch(myCompanyProvider);
    final hasCompany = company.value != null;
    final async = ref.watch(companyGalleryAdminProvider);

    return Scaffold(
      floatingActionButton: hasCompany
          ? FloatingActionButton.extended(
              onPressed: () => _add(context, ref),
              backgroundColor: context.colors.primary,
              foregroundColor: context.colors.onPrimary,
              icon: const Icon(Icons.add_photo_alternate_outlined),
              label: Text(l.addPhotoCta),
            )
          : null,
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.all(AppSpacing.lg),
              child: JzTopBar(title: l.manageGalleryTitle),
            ),
            Expanded(
              child: company.isLoading
                  ? const JzLoader()
                  : !hasCompany
                  ? JzEmptyState(
                      icon: Icons.business_outlined,
                      title: l.noCompanyTitle,
                      message: l.noCompanyBody,
                    )
                  : async.when(
                      loading: () => const JzLoader(),
                      error: (_, _) => JzErrorState(
                        title: l.errorTitle,
                        message: l.errUnknown,
                        retryLabel: l.retry,
                        onRetry: () =>
                            ref.invalidate(companyGalleryAdminProvider),
                      ),
                      data: (items) {
                        if (items.isEmpty) {
                          return JzEmptyState(
                            icon: Icons.photo_library_outlined,
                            title: l.noGalleryTitle,
                          );
                        }
                        return GridView.builder(
                          padding: const EdgeInsets.fromLTRB(
                            AppSpacing.lg,
                            0,
                            AppSpacing.lg,
                            96,
                          ),
                          gridDelegate:
                              const SliverGridDelegateWithFixedCrossAxisCount(
                                crossAxisCount: 2,
                                mainAxisSpacing: AppSpacing.md,
                                crossAxisSpacing: AppSpacing.md,
                              ),
                          itemCount: items.length,
                          itemBuilder: (context, i) => _GalleryTile(
                            item: items[i],
                            onRemove: () => _remove(context, ref, items[i].id),
                          ),
                        );
                      },
                    ),
            ),
          ],
        ),
      ),
    );
  }
}

class _GalleryTile extends StatelessWidget {
  const _GalleryTile({required this.item, required this.onRemove});
  final GalleryItem item;
  final VoidCallback onRemove;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    return ClipRRect(
      borderRadius: BorderRadius.circular(AppRadius.md),
      child: Stack(
        fit: StackFit.expand,
        children: [
          CachedNetworkImage(
            imageUrl: item.mediaUrl,
            fit: BoxFit.cover,
            errorWidget: (_, _, _) => ColoredBox(
              color: colors.surfaceVariant,
              child: Icon(
                Icons.broken_image_outlined,
                color: colors.textSecondary,
              ),
            ),
          ),
          Positioned(
            top: AppSpacing.xs,
            right: AppSpacing.xs,
            child: IconButton(
              tooltip: context.l10n.remove,
              onPressed: onRemove,
              style: IconButton.styleFrom(
                backgroundColor: Colors.black54,
                foregroundColor: Colors.white,
              ),
              icon: const Icon(Icons.close_rounded, size: 20),
            ),
          ),
        ],
      ),
    );
  }
}

class _AddGallerySheet extends ConsumerStatefulWidget {
  const _AddGallerySheet();

  @override
  ConsumerState<_AddGallerySheet> createState() => _AddGallerySheetState();
}

class _AddGallerySheetState extends ConsumerState<_AddGallerySheet> {
  final _caption = TextEditingController();
  Uint8List? _photo;
  bool _saving = false;

  @override
  void dispose() {
    _caption.dispose();
    super.dispose();
  }

  Future<void> _pick() async {
    final bytes = await pickCompanyPhoto(context, maxWidth: 1600);
    if (bytes != null && mounted) setState(() => _photo = bytes);
  }

  Future<void> _save() async {
    final photo = _photo;
    if (photo == null) return _pick();
    setState(() => _saving = true);
    try {
      await ref
          .read(companyAdminRepositoryProvider)
          .addGalleryPhoto(bytes: photo, caption: _caption.text.trim());
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      // Without this, a failed write left the button spinning forever.
      if (mounted) showErrorSnack(context, localizedError(context, e));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    final photo = _photo;
    return Padding(
      padding: EdgeInsets.fromLTRB(
        AppSpacing.lg,
        AppSpacing.lg,
        AppSpacing.lg,
        MediaQuery.of(context).viewInsets.bottom + AppSpacing.lg,
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            l.addPhotoCta,
            style: context.text.titleMedium?.copyWith(
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: AppSpacing.lg),
          Semantics(
            button: true,
            label: photo == null ? l.galleryPickPhoto : l.galleryChangePhoto,
            child: InkWell(
              onTap: _saving ? null : _pick,
              borderRadius: BorderRadius.circular(AppRadius.md),
              child: AspectRatio(
                aspectRatio: 16 / 10,
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(AppRadius.md),
                  child: photo != null
                      ? Image.memory(photo, fit: BoxFit.cover)
                      : DecoratedBox(
                          decoration: BoxDecoration(
                            color: colors.surfaceVariant,
                            border: Border.all(color: colors.border),
                            borderRadius: BorderRadius.circular(AppRadius.md),
                          ),
                          child: Column(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              Icon(
                                Icons.add_a_photo_outlined,
                                size: 36,
                                color: colors.textSecondary,
                              ),
                              const SizedBox(height: AppSpacing.sm),
                              Padding(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: AppSpacing.lg,
                                ),
                                child: Text(
                                  l.galleryPickHint,
                                  textAlign: TextAlign.center,
                                  style: context.text.bodySmall?.copyWith(
                                    color: colors.textSecondary,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                ),
              ),
            ),
          ),
          const SizedBox(height: AppSpacing.md),
          JzTextField(
            label: l.captionLabel,
            controller: _caption,
            inputFormatters: [LengthLimitingTextInputFormatter(120)],
          ),
          const SizedBox(height: AppSpacing.lg),
          JzPrimaryButton(
            label: photo == null ? l.galleryPickPhoto : l.add,
            loading: _saving,
            onPressed: _save,
          ),
        ],
      ),
    );
  }
}

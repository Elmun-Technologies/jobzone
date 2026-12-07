import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../app/router/routes.dart';
import '../../../core/config/env.dart';
import '../../../design_system/design_system.dart';
import '../../../localization/l10n_extension.dart';
import 'widgets/photo_backdrop.dart';

/// Welcome — one cinematic photo (a crew on a build site at dusk) graded into
/// the canvas, the brand mark top-left, a line of trade tags, the promise in
/// big light type, a paper pill to start and the sign-in link.
class WelcomePage extends StatelessWidget {
  const WelcomePage({super.key});

  @override
  Widget build(BuildContext context) {
    return FirstRunTheme(child: Builder(builder: _build));
  }

  Widget _build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    final tags = [
      l.welcomeTagBuilder,
      l.welcomeTagDriver,
      l.welcomeTagChef,
      l.welcomeTagCourier,
      l.welcomeTagSeller,
      l.welcomeTagWaiter,
    ];
    return Scaffold(
      backgroundColor: colors.background,
      body: Stack(
        fit: StackFit.expand,
        children: [
          const PhotoBackdrop(
            asset: 'assets/images/welcome_hero.webp',
            alignment: Alignment(0, -0.6),
            fadeFrom: 0.3,
          ),
          SafeArea(
            child: JzFillViewport(
              padding: const EdgeInsets.fromLTRB(
                AppSpacing.xl,
                AppSpacing.md,
                AppSpacing.xl,
                AppSpacing.lg,
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const _BrandMark(),
                  // The photo owns the top of the screen; on a short phone
                  // with big text this gap is what gives way, then it scrolls.
                  const Expanded(child: SizedBox(height: 120)),
                  JzFadeSlideIn(
                    child: Wrap(
                      spacing: AppSpacing.sm,
                      runSpacing: AppSpacing.sm,
                      children: [for (final t in tags) _Tag(t)],
                    ),
                  ),
                  const SizedBox(height: AppSpacing.xl),
                  JzFadeSlideIn(
                    delay: const Duration(milliseconds: 80),
                    child: HighlightText(
                      l.welcomeTitle,
                      highlightColor: colors.accent,
                      style: context.text.displayMedium?.copyWith(
                        color: colors.textPrimary,
                        height: 1.06,
                      ),
                    ),
                  ),
                  const SizedBox(height: AppSpacing.md),
                  Text(
                    l.welcomeSubtitle,
                    style: context.text.bodyLarge?.copyWith(
                      color: colors.textSecondary,
                      height: 1.45,
                    ),
                  ),
                  const SizedBox(height: AppSpacing.xl),
                  JzPrimaryButton(
                    label: l.getStarted,
                    onPressed: () => context.go(
                      Env.hasSupabase ? Routes.createAccount : Routes.home,
                    ),
                  ),
                  const SizedBox(height: AppSpacing.sm),
                  Center(
                    child: Wrap(
                      alignment: WrapAlignment.center,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      children: [
                        Text(
                          l.alreadyHaveAccount,
                          style: context.text.bodyMedium?.copyWith(
                            color: colors.textSecondary,
                          ),
                        ),
                        GestureDetector(
                          // Padded to a thumb-sized target.
                          behavior: HitTestBehavior.opaque,
                          onTap: () => context.push(Routes.signIn),
                          child: JzTapTarget(
                            child: Padding(
                              padding: const EdgeInsets.symmetric(
                                vertical: AppSpacing.md,
                                horizontal: AppSpacing.sm,
                              ),
                              child: Text(
                                l.signIn,
                                style: context.text.bodyMedium?.copyWith(
                                  color: colors.textPrimary,
                                  fontWeight: FontWeight.w600,
                                  decoration: TextDecoration.underline,
                                  decorationColor: colors.textSecondary,
                                ),
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// The app icon as a small rounded tile — self-contained artwork.
class _BrandMark extends StatelessWidget {
  const _BrandMark();

  @override
  Widget build(BuildContext context) {
    return ClipRRect(
      borderRadius: BorderRadius.circular(12),
      child: Image.asset(
        'assets/icon/icon.png',
        width: 40,
        height: 40,
        fit: BoxFit.cover,
        errorBuilder: (context, _, _) =>
            Container(width: 40, height: 40, color: context.colors.accent),
      ),
    );
  }
}

/// A trade as a glassy hairline pill over the photo.
class _Tag extends StatelessWidget {
  const _Tag(this.label);
  final String label;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    return Container(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.md,
        vertical: AppSpacing.sm,
      ),
      decoration: BoxDecoration(
        color: colors.background.withValues(alpha: 0.4),
        borderRadius: BorderRadius.circular(AppRadius.pill),
        border: Border.all(color: colors.textPrimary.withValues(alpha: 0.18)),
      ),
      child: Text(
        label,
        style: context.text.labelMedium?.copyWith(color: colors.textPrimary),
      ),
    );
  }
}

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../app/router/routes.dart';
import '../../../design_system/design_system.dart';
import '../../../localization/l10n_extension.dart';
import '../../../shared/providers/app_flags.dart';
import 'widgets/photo_backdrop.dart';

class _Slide {
  const _Slide(this.photo, this.alignment, this.title, this.body);
  final String photo;
  final Alignment alignment;
  final String title;
  final String body;
}

/// Three full-bleed photo slides: real people at real work, the claim in
/// big light type over the graded bottom of the photo, a "01 / 03" counter
/// and a round volt arrow. No drawn mock-ups — the photo carries the mood,
/// the sentence carries the promise.
class OnboardingPage extends ConsumerStatefulWidget {
  const OnboardingPage({super.key});

  @override
  ConsumerState<OnboardingPage> createState() => _OnboardingPageState();
}

class _OnboardingPageState extends ConsumerState<OnboardingPage> {
  final _controller = PageController();
  int _index = 0;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  Future<void> _finish() async {
    await ref.read(appFlagsProvider.notifier).markOnboardingSeen();
    // The language picker already ran (it gates onboarding), so the next stop
    // is the welcome/auth screen. The router guard enforces this hop too.
    if (mounted) context.go(Routes.welcome);
  }

  void _next(bool isLast) {
    if (isLast) {
      _finish();
    } else {
      _controller.nextPage(
        duration: const Duration(milliseconds: 420),
        curve: Curves.easeOutCubic,
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    return FirstRunTheme(child: Builder(builder: _build));
  }

  Widget _build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    final slides = [
      _Slide(
        'assets/images/onboarding_jobs.webp',
        const Alignment(-0.2, -1),
        l.onboard1Title,
        l.onboard1Body,
      ),
      _Slide(
        'assets/images/onboarding_map.webp',
        Alignment.topCenter,
        l.onboard2Title,
        l.onboard2Body,
      ),
      _Slide(
        'assets/images/onboarding_chat.webp',
        Alignment.topCenter,
        l.onboard3Title,
        l.onboard3Body,
      ),
    ];
    final isLast = _index == slides.length - 1;

    return Scaffold(
      backgroundColor: colors.background,
      body: Stack(
        fit: StackFit.expand,
        children: [
          PageView.builder(
            controller: _controller,
            itemCount: slides.length,
            onPageChanged: (i) => setState(() => _index = i),
            itemBuilder: (_, i) =>
                _SlideView(slide: slides[i], page: i, controller: _controller),
          ),
          // Top: counter left, skip right.
          Align(
            alignment: Alignment.topCenter,
            child: SafeArea(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(
                  AppSpacing.xl,
                  AppSpacing.sm,
                  AppSpacing.md,
                  0,
                ),
                child: SizedBox(
                  height: 48,
                  child: Row(
                    children: [
                      StepCounter(index: _index, count: slides.length),
                      const Spacer(),
                      Flexible(
                        child: AnimatedOpacity(
                          opacity: isLast ? 0 : 1,
                          duration: const Duration(milliseconds: 180),
                          child: TextButton(
                            onPressed: isLast ? null : _finish,
                            style: TextButton.styleFrom(
                              foregroundColor: colors.textPrimary,
                              backgroundColor: colors.background.withValues(
                                alpha: 0.35,
                              ),
                              shape: const StadiumBorder(),
                              padding: const EdgeInsets.symmetric(
                                horizontal: AppSpacing.lg,
                              ),
                            ),
                            child: Text(
                              l.skip,
                              style: context.text.labelLarge?.copyWith(
                                fontWeight: FontWeight.w500,
                              ),
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
          // Bottom controls: progress segments + the round arrow; on the
          // last slide they give way to the full-width paper pill.
          Align(
            alignment: Alignment.bottomCenter,
            child: SafeArea(
              top: false,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(
                  AppSpacing.xl,
                  0,
                  AppSpacing.xl,
                  AppSpacing.lg,
                ),
                child: SizedBox(
                  height: 64,
                  child: AnimatedSwitcher(
                    duration: const Duration(milliseconds: 260),
                    switchInCurve: Curves.easeOutCubic,
                    child: isLast
                        ? JzPrimaryButton(
                            key: const ValueKey('start'),
                            label: l.getStarted,
                            onPressed: _finish,
                          )
                        : Row(
                            key: const ValueKey('next'),
                            children: [
                              Expanded(
                                child: _Progress(
                                  count: slides.length,
                                  index: _index,
                                ),
                              ),
                              const SizedBox(width: AppSpacing.xl),
                              VoltArrowButton(
                                semanticLabel: l.continueLabel,
                                onTap: () => _next(isLast),
                              ),
                            ],
                          ),
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// One slide: the photo (with a slow parallax as the pager moves) and the
/// claim set low over its graded bottom, clear of the controls.
class _SlideView extends StatelessWidget {
  const _SlideView({
    required this.slide,
    required this.page,
    required this.controller,
  });

  final _Slide slide;
  final int page;
  final PageController controller;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    return Stack(
      fit: StackFit.expand,
      children: [
        AnimatedBuilder(
          animation: controller,
          builder: (context, child) {
            double delta = 0;
            if (controller.hasClients && controller.position.haveDimensions) {
              delta = (controller.page ?? page.toDouble()) - page;
            }
            return FractionalTranslation(
              translation: Offset(delta * 0.35, 0),
              child: child,
            );
          },
          child: PhotoBackdrop(asset: slide.photo, alignment: slide.alignment),
        ),
        // The claim sits low; on a short phone with large text it scrolls
        // within the space between the top bar and the controls.
        Positioned.fill(
          child: SafeArea(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(
                AppSpacing.xl,
                64,
                AppSpacing.xl,
                64 + AppSpacing.lg + AppSpacing.xl,
              ),
              child: Align(
                alignment: Alignment.bottomLeft,
                child: SingleChildScrollView(
                  reverse: true,
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      HighlightText(
                        slide.title,
                        highlightColor: colors.accent,
                        style: context.text.displaySmall?.copyWith(
                          color: colors.textPrimary,
                          height: 1.08,
                        ),
                      ),
                      const SizedBox(height: AppSpacing.md),
                      Text(
                        slide.body,
                        style: context.text.bodyLarge?.copyWith(
                          color: colors.textSecondary,
                          height: 1.45,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }
}

/// Thin progress segments — the done ones in paper, the rest a hairline.
class _Progress extends StatelessWidget {
  const _Progress({required this.count, required this.index});
  final int count;
  final int index;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    return Row(
      children: [
        for (var i = 0; i < count; i++) ...[
          if (i > 0) const SizedBox(width: 6),
          Expanded(
            child: AnimatedContainer(
              duration: const Duration(milliseconds: 260),
              height: 3,
              decoration: BoxDecoration(
                color: i <= index ? colors.textPrimary : colors.surfaceVariant,
                borderRadius: BorderRadius.circular(AppRadius.pill),
              ),
            ),
          ),
        ],
      ],
    );
  }
}

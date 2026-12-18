import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lottie/lottie.dart';

import '../../../app/router/routes.dart';
import '../../../design_system/design_system.dart';
import '../../auth/application/session_flags.dart';

/// Branded splash. While the brand animation plays, the router flags are
/// hydrated from the restored session's profile, so the first hop lands right:
/// a returning account goes straight to its shell instead of re-onboarding.
class SplashPage extends ConsumerStatefulWidget {
  const SplashPage({super.key});

  @override
  ConsumerState<SplashPage> createState() => _SplashPageState();
}

class _SplashPageState extends ConsumerState<SplashPage>
    with SingleTickerProviderStateMixin {
  /// The brand-kit splash runs 3 s at 30 fps; played 1.5x it lands the pin,
  /// both rings and the wordmark in 2 s.
  static const _speed = 1.5;

  /// How long the splash holds at minimum, so the animation is seen.
  static const _minShow = Duration(milliseconds: 1900);

  late final AnimationController _controller = AnimationController(
    vsync: this,
  );

  @override
  void initState() {
    super.initState();
    _boot();
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  Future<void> _boot() async {
    await Future.wait([
      hydrateSessionFlags(ref), // no-op offline / signed out
      Future<void>.delayed(_minShow),
    ]);
    if (mounted) context.go(Routes.welcome);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      // The native launch screen is ink with the volt pin; the animation
      // continues on the same ink so the hand-off is seamless.
      backgroundColor: JzColors.brandInk,
      body: Center(
        child: Lottie.asset(
          'assets/lottie/yolla_splash.json',
          controller: _controller,
          fit: BoxFit.contain,
          onLoaded: (composition) {
            _controller
              ..duration = composition.duration * (1 / _speed)
              ..forward();
          },
          // If the file can't be decoded, fall back to the static mark.
          errorBuilder: (context, error, stack) => Image.asset(
            'assets/icon/splash_logo.png',
            width: 120,
            height: 120,
          ),
        ),
      ),
    );
  }
}

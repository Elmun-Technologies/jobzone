import 'package:flutter/material.dart';
import 'package:lottie/lottie.dart';

/// Centered Yolla loader for full-screen / section loading: the pin mark
/// bouncing with its ring (brand kit Lottie). Volt pin on dark, ink pin on
/// light.
class JzLoader extends StatelessWidget {
  const JzLoader({super.key, this.size = 72});

  final double size;

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    return Center(
      child: Lottie.asset(
        dark
            ? 'assets/lottie/yolla_loader.json'
            : 'assets/lottie/yolla_loader_light.json',
        width: size,
        height: size,
        // Until the file is decoded (a frame or two), hold the loader's
        // footprint so layouts don't jump.
        frameBuilder: (context, child, composition) =>
            composition == null ? SizedBox.square(dimension: size) : child,
        errorBuilder: (context, error, stack) => SizedBox.square(
          dimension: size,
          child: const Center(child: CircularProgressIndicator()),
        ),
      ),
    );
  }
}

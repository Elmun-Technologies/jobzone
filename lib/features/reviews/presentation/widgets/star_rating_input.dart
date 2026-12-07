import 'package:flutter/material.dart';

import '../../../../design_system/design_system.dart';
import '../../../../localization/l10n_extension.dart';

/// Row of five tappable stars for selecting a 1–5 rating.
class StarRatingInput extends StatelessWidget {
  const StarRatingInput({
    super.key,
    required this.rating,
    required this.onChanged,
    this.size = 40,
  });

  final int rating;
  final ValueChanged<int> onChanged;
  final double size;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        for (var i = 1; i <= 5; i++)
          IconButton(
            tooltip: context.l10n.ratingStar(i),
            onPressed: () => onChanged(i),
            iconSize: size,
            padding: const EdgeInsets.symmetric(horizontal: AppSpacing.xs),
            // 48 dp tall so each star is a comfortable thumb target.
            constraints: const BoxConstraints(minWidth: 44, minHeight: 48),
            isSelected: i <= rating,
            icon: Icon(
              i <= rating ? Icons.star_rounded : Icons.star_outline_rounded,
              color: i <= rating ? colors.warning : colors.textSecondary,
            ),
          ),
      ],
    );
  }
}

/// Compact read-only star row for displaying an average/individual rating.
class StarRatingDisplay extends StatelessWidget {
  const StarRatingDisplay({super.key, required this.rating, this.size = 16});

  final double rating;
  final double size;

  @override
  Widget build(BuildContext context) {
    final colors = context.colors;
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        for (var i = 1; i <= 5; i++)
          // Rounded to the nearest half so 4.5 shows four and a half stars,
          // matching the number printed beside it.
          Icon(
            switch ((rating * 2).round() / 2 - (i - 1)) {
              >= 1 => Icons.star_rounded,
              >= 0.5 => Icons.star_half_rounded,
              _ => Icons.star_outline_rounded,
            },
            size: size,
            color: colors.warning,
          ),
      ],
    );
  }
}

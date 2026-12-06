import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../design_system/design_system.dart';
import '../../localization/l10n_extension.dart';

/// Persistent bottom-navigation scaffold wrapping the four primary tabs.
/// Each branch keeps its own navigation stack across tab switches.
class AppShell extends StatelessWidget {
  const AppShell({super.key, required this.navigationShell});

  final StatefulNavigationShell navigationShell;

  void _onTap(int index) {
    navigationShell.goBranch(
      index,
      // Tapping the active tab again resets it to its initial route.
      initialLocation: index == navigationShell.currentIndex,
    );
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    return Scaffold(
      body: navigationShell,
      bottomNavigationBar: JzNavBar(
        selectedIndex: navigationShell.currentIndex,
        onSelected: _onTap,
        items: [
          JzNavItem(
            icon: Icons.home_outlined,
            selectedIcon: Icons.home_rounded,
            label: l.navHome,
          ),
          JzNavItem(
            icon: Icons.explore_outlined,
            selectedIcon: Icons.explore_rounded,
            label: l.navExplore,
          ),
          JzNavItem(
            icon: Icons.bookmark_border_rounded,
            selectedIcon: Icons.bookmark_rounded,
            label: l.bookmarks,
          ),
          JzNavItem(
            icon: Icons.chat_bubble_outline_rounded,
            selectedIcon: Icons.chat_bubble_rounded,
            label: l.navChat,
          ),
          JzNavItem(
            icon: Icons.person_outline_rounded,
            selectedIcon: Icons.person_rounded,
            label: l.navProfile,
          ),
        ],
      ),
    );
  }
}

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../../design_system/design_system.dart';
import '../../../localization/l10n_extension.dart';

/// Persistent bottom-navigation scaffold for the employer ("Yolla Business")
/// experience. Mirrors the seeker [AppShell] but with the five recruiter tabs:
/// Dashboard · My Jobs · Applicants · Messages · Company.
class EmployerShell extends StatelessWidget {
  const EmployerShell({super.key, required this.navigationShell});

  final StatefulNavigationShell navigationShell;

  void _onTap(int index) {
    navigationShell.goBranch(
      index,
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
            icon: Icons.dashboard_outlined,
            selectedIcon: Icons.dashboard_rounded,
            label: l.navDashboard,
          ),
          JzNavItem(
            icon: Icons.work_outline_rounded,
            selectedIcon: Icons.work_rounded,
            label: l.navMyJobsTab,
          ),
          JzNavItem(
            icon: Icons.people_outline_rounded,
            selectedIcon: Icons.people_rounded,
            label: l.navApplicants,
          ),
          JzNavItem(
            icon: Icons.chat_bubble_outline_rounded,
            selectedIcon: Icons.chat_bubble_rounded,
            label: l.navChat,
          ),
          JzNavItem(
            icon: Icons.business_outlined,
            selectedIcon: Icons.business_rounded,
            label: l.navCompany,
          ),
        ],
      ),
    );
  }
}

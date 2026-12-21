import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../core/config/flavors.dart';
import '../core/storage/local_cache.dart';
import '../core/supabase/supabase_providers.dart';
import '../design_system/design_system.dart';
import '../features/geo/application/local_area_controller.dart';
import '../features/notifications/application/push_providers.dart';
import '../features/notifications/presentation/widgets/notification_toast.dart';
import '../shared/providers/account_scope.dart';
import '../localization/generated/app_localizations.dart';
import '../localization/locale_controller.dart';
import 'router/app_router.dart';

/// Root widget. Watches the router, theme mode and locale providers so the
/// whole app re-renders when the user changes appearance or language.
class YollaApp extends ConsumerWidget {
  const YollaApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    ref.watch(localAreaLifecycleProvider);
    final router = ref.watch(goRouterProvider);
    final themeMode = ref.watch(themeModeControllerProvider);
    final locale = ref.watch(localeControllerProvider);

    // Every per-account cache is dropped the moment the signed-in identity
    // changes. None of those providers auto-dispose, and each resolves the
    // uid once when first built, so without this the next account to sign in
    // on this device inherits the previous one's applications, bookmarks,
    // résumés, chats and profile.
    ref.listen(currentUserIdProvider, (previous, next) {
      if (previous == next) return;
      // Includes account deletion, session expiration and direct user swaps.
      unawaited(
        purgeInactiveAccountData(ref.read(sharedPreferencesProvider), next),
      );
      invalidateAccountScope(ref);
    });

    // Register this device for push once the user is signed in. No-op unless
    // Firebase is configured (else pushServiceProvider is a NoopPushService).
    ref.listen(authStateChangesProvider, (_, next) {
      final event = next.value?.event;
      if (event == AuthChangeEvent.signedIn ||
          event == AuthChangeEvent.initialSession) {
        ref.read(pushServiceProvider).initialize();
      }
    });

    // Navigate to the relevant screen when the user taps a push notification.
    ref.listen(pushDeepLinksProvider, (_, next) {
      if (next.isLoading || next.hasError) return;
      final path = next.asData?.value;
      if (path != null && ref.read(currentUserIdProvider) != null) {
        router.push(path);
      }
    });

    return MaterialApp.router(
      title: FlavorConfig.appTitle,
      debugShowCheckedModeBanner: false,
      routerConfig: router,
      theme: AppTheme.light(),
      darkTheme: AppTheme.dark(),
      themeMode: themeMode,
      locale: locale,
      supportedLocales: AppLocalizations.supportedLocales,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      builder: (context, child) {
        // Keep intl's DateFormat (CV periods, "posted on", chat/notification
        // timestamps) in sync with the resolved in-app language so dates render
        // in uz/ru/en — not the device default. This is the single root-cause
        // fix for every bare DateFormat.* call across the app.
        Intl.defaultLocale = Localizations.localeOf(context).toString();
        // Above the Navigator so an incoming notification pops over whatever
        // route the user is on. A system push only fires when the app is
        // backgrounded — this is the foreground half of the same alert.
        // Blue-collar users often run 150–200% system fonts. Clamp so
        // fixed-height cards / the 5-tab bar stay usable, while still
        // honouring a comfortable increase.
        final media = MediaQuery.of(context);
        final clamped = media.copyWith(
          textScaler: media.textScaler.clamp(maxScaleFactor: 1.3),
        );
        return MediaQuery(
          data: clamped,
          child: NotificationToastHost(child: child ?? const SizedBox.shrink()),
        );
      },
    );
  }
}

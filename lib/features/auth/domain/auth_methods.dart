/// Which sign-in methods the backend has switched on (`/auth/v1/settings`), so
/// the auth pages offer only those. Twin of `webapp/src/lib/auth-providers.ts`.
///
/// A button for a method that is off opens the browser on the auth server's
/// raw JSON error ("provider is not enabled").
class AuthMethods {
  const AuthMethods({
    required this.google,
    required this.apple,
    required this.phone,
  });

  /// An unreadable answer shows every method: a hiccup must never take a
  /// working one away. The same goes for a method the answer does not mention.
  factory AuthMethods.fromSettings(Object? body) {
    final external = body is Map ? body['external'] : null;
    if (external is! Map) return all;
    bool on(String key) => external[key] != false;
    return AuthMethods(
      google: on('google'),
      apple: on('apple'),
      phone: on('phone'),
    );
  }

  static const all = AuthMethods(google: true, apple: true, phone: true);

  /// Until the backend has answered.
  static const none = AuthMethods(google: false, apple: false, phone: false);

  final bool google;
  final bool apple;
  final bool phone;
}

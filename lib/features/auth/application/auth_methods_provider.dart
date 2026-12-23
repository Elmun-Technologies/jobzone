import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:http/http.dart' as http;

import '../../../core/config/env.dart';
import '../domain/auth_methods.dart';

/// Read again each time an auth page opens, so a method switched on (or a
/// connection regained) shows up without a restart.
final authMethodsProvider = FutureProvider.autoDispose<AuthMethods>((
  ref,
) async {
  if (!Env.hasSupabase) return AuthMethods.all;
  try {
    final response = await http
        .get(
          Uri.parse('${Env.supabaseUrl}/auth/v1/settings'),
          headers: {'apikey': Env.supabaseAnonKey},
        )
        .timeout(const Duration(seconds: 3));
    if (response.statusCode != 200) return AuthMethods.all;
    return AuthMethods.fromSettings(jsonDecode(response.body));
  } catch (_) {
    return AuthMethods.all;
  }
});

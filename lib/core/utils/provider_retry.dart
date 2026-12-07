import 'package:supabase_flutter/supabase_flutter.dart';

/// App-wide retry policy for failed providers (passed to `ProviderScope`).
///
/// Riverpod 3's default retries a failing provider up to 10 times with
/// backoff (~38 s in all), and the screen sits on a spinner the whole time
/// instead of showing its error state and Retry button. Here:
/// - a server answer (PostgREST / auth / storage error) is not retried — the
///   same request gets the same answer, so surface it at once;
/// - anything else (a dropped connection, a timeout) gets two quick retries,
///   enough to ride out a mobile network blip.
Duration? appProviderRetry(int retryCount, Object error) {
  if (error is Error) return null; // programming bugs never self-heal
  if (error is PostgrestException ||
      error is AuthException ||
      error is StorageException) {
    return null;
  }
  if (retryCount >= 2) return null;
  return Duration(milliseconds: 400 * (retryCount + 1));
}

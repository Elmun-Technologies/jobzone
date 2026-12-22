import 'dart:async';
import 'package:flutter/material.dart';
import '../widgets/legal_links.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:pinput/pinput.dart';

import '../../../../app/router/routes.dart';
import '../../../../core/utils/validators.dart';
import '../../../../design_system/design_system.dart';
import '../../../../localization/l10n_extension.dart';
import '../../../../shared/widgets/snackbars.dart';
import '../../application/auth_controller.dart';
import '../util/auth_failure_message.dart';
import '../util/uz_phone_input_formatter.dart';
import '../widgets/auth_header.dart';

/// Phone sign-in/up. The one-time code is delivered as a **Telegram message**
/// (Telegram Gateway via the Send-SMS auth hook), not an SMS. One flow covers
/// both login and registration: a new phone gets an account and the router's
/// role/setup guards take over; a returning one is hydrated straight to its
/// shell by ChooseRolePage.
class PhoneSignInPage extends ConsumerStatefulWidget {
  const PhoneSignInPage({super.key});

  @override
  ConsumerState<PhoneSignInPage> createState() => _PhoneSignInPageState();
}

class _PhoneSignInPageState extends ConsumerState<PhoneSignInPage> {
  final _phone = TextEditingController();
  final _pin = TextEditingController();

  /// E.164 number the code was sent to; null while still on the phone stage.
  String? _sentTo;
  Timer? _clock;
  final _until = <String, DateTime>{};
  int get _wait {
    final deadline = _until[_sentTo];
    if (deadline == null) return 0;
    return ((deadline.difference(DateTime.now()).inMilliseconds + 999) ~/ 1000)
        .clamp(0, 60);
  }

  void _codeRequested(String phone) {
    _clock?.cancel();
    _until.removeWhere((_, until) => !until.isAfter(DateTime.now()));
    _until[phone] = DateTime.now().add(const Duration(seconds: 60));
    _pin.clear();
    setState(() => _sentTo = phone);
    _clock = Timer.periodic(const Duration(seconds: 1), (t) {
      if (_until.values.every((d) => !d.isAfter(DateTime.now()))) t.cancel();
      if (_sentTo != null) setState(() {});
    });
  }

  @override
  void dispose() {
    _clock?.cancel();
    _phone.dispose();
    _pin.dispose();
    super.dispose();
  }

  Future<void> _sendCode() async {
    if (ref.read(authControllerProvider).isLoading) return;
    final l = context.l10n;
    // The field holds only the national part; "+998" is fixed in the UI.
    final normalized = Validators.uzLocalPhoneE164(_phone.text);
    if (normalized == null) {
      showErrorSnack(context, l.valPhoneRequired);
      return;
    }
    if (_until[normalized]?.isAfter(DateTime.now()) ?? false) {
      setState(() => _sentTo = normalized);
      return;
    }
    final ok = await ref
        .read(authControllerProvider.notifier)
        .sendPhoneOtp(normalized);
    if (!mounted) return;
    if (ok) {
      _codeRequested(normalized);
    } else {
      showErrorSnack(
        context,
        authFailureMessage(context, ref.read(authControllerProvider).error!),
      );
    }
  }

  Future<void> _verify(String code) async {
    final phone = _sentTo;
    if (phone == null || ref.read(authControllerProvider).isLoading) return;
    final ok = await ref
        .read(authControllerProvider.notifier)
        .verifyPhoneOtp(phone: phone, token: code);
    if (!mounted) return;
    if (ok) {
      // New accounts pick a role next; returning accounts are bounced onward
      // by the router once ChooseRolePage hydrates their finished profile.
      context.go(Routes.chooseRole);
    } else {
      showErrorSnack(
        context,
        authFailureMessage(context, ref.read(authControllerProvider).error!),
      );
    }
  }

  Future<void> _resend() async {
    final phone = _sentTo;
    if (phone == null ||
        _wait > 0 ||
        ref.read(authControllerProvider).isLoading) {
      return;
    }
    final ok = await ref
        .read(authControllerProvider.notifier)
        .sendPhoneOtp(phone);
    if (!mounted || _sentTo != phone) return;
    if (ok) {
      _codeRequested(phone);
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(context.l10n.codeResent)));
    } else {
      showErrorSnack(
        context,
        authFailureMessage(context, ref.read(authControllerProvider).error!),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final colors = context.colors;
    final loading = ref.watch(authControllerProvider).isLoading;

    final base = PinTheme(
      width: 46,
      height: 56,
      textStyle: context.text.headlineSmall,
      decoration: BoxDecoration(
        color: colors.surfaceVariant,
        borderRadius: BorderRadius.circular(AppRadius.md),
      ),
    );

    return Scaffold(
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(
            AppSpacing.xl,
            AppSpacing.xl,
            AppSpacing.xl,
            AppSpacing.xxl,
          ),
          children: _sentTo == null
              ? [
                  AuthHeader(
                    title: l.phoneSignInTitle,
                    subtitle: l.phoneSignInSubtitle,
                    showBack: true,
                  ),
                  const SizedBox(height: AppSpacing.xxl),
                  JzTextField(
                    label: l.phoneNumber,
                    hint: '90 123 45 67',
                    controller: _phone,
                    keyboardType: TextInputType.phone,
                    autofillHints: const [
                      AutofillHints.telephoneNumberNational,
                    ],
                    inputFormatters: const [UzLocalPhoneFormatter()],
                    prefix: Padding(
                      padding: const EdgeInsets.only(
                        left: AppSpacing.lg,
                        right: AppSpacing.sm,
                      ),
                      child: Text(
                        '+998',
                        style: context.text.bodyLarge?.copyWith(
                          color: colors.textSecondary,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(height: AppSpacing.sm),
                  // Telegram Gateway can only reach numbers that have a
                  // Telegram account — saying so up front beats a silent
                  // "no code arrived".
                  Text(
                    l.phoneHint,
                    style: context.text.bodySmall?.copyWith(
                      color: colors.textSecondary,
                    ),
                  ),
                  const SizedBox(height: AppSpacing.xl),
                  const LegalLinks(),
                  const SizedBox(height: AppSpacing.lg),
                  JzPrimaryButton(
                    label: l.sendCode,
                    loading: loading,
                    onPressed: _sendCode,
                  ),
                ]
              : [
                  AuthHeader(
                    title: l.verifyCodeTitle,
                    subtitle: '${l.phoneCodeSubtitle}\n*$_sentTo*',
                    showBack: true,
                  ),
                  const SizedBox(height: AppSpacing.xxl),
                  Pinput(
                    length: 6,
                    controller: _pin,
                    enabled: !loading,
                    defaultPinTheme: base,
                    focusedPinTheme: base.copyWith(
                      decoration: base.decoration!.copyWith(
                        border: Border.all(color: colors.primary, width: 1.5),
                      ),
                    ),
                    onCompleted: _verify,
                  ),
                  const SizedBox(height: AppSpacing.xl),
                  Text(
                    l.didntReceiveOtp,
                    textAlign: TextAlign.center,
                    style: context.text.bodyMedium?.copyWith(
                      color: colors.textSecondary,
                    ),
                  ),
                  const SizedBox(height: AppSpacing.xs),
                  Center(
                    child: TextButton(
                      onPressed: loading || _wait > 0 ? null : _resend,
                      child: Text(
                        _wait > 0
                            ? '${l.resendCode} · ${_wait}s'
                            : l.resendCode,
                      ),
                    ),
                  ),
                  Center(
                    child: TextButton(
                      onPressed: loading
                          ? null
                          : () => context.go(Routes.signIn),
                      child: Text(l.useLinkedLogin),
                    ),
                  ),
                  const SizedBox(height: AppSpacing.sm),
                  Center(
                    child: GestureDetector(
                      behavior: HitTestBehavior.opaque,
                      onTap: loading
                          ? null
                          : () => setState(() {
                              _sentTo = null;
                              _pin.clear();
                            }),
                      child: JzTapTarget(
                        child: Text(
                          l.changePhoneNumber,
                          style: context.text.bodyMedium?.copyWith(
                            color: colors.textSecondary,
                            decoration: TextDecoration.underline,
                          ),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(height: AppSpacing.xl),
                  JzPrimaryButton(
                    label: l.verify,
                    loading: loading,
                    onPressed: () {
                      if (_pin.text.length == 6) _verify(_pin.text);
                    },
                  ),
                ],
        ),
      ),
    );
  }
}

import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:jobzone/features/monetization/domain/checkout_url.dart';

void main() {
  test('listing order and tier survive both payment URL encodings', () {
    final returnUrl = listingPaymentReturnUrl(
      webBaseUrl: 'https://example.test/',
      locale: 'uz',
      jobId: 'job-1',
      orderId: 'ord-2',
      tierCode: 'tier_premium',
    );
    expect(
      returnUrl,
      'https://example.test/uz/employer/jobs/job-1/paid?order=ord-2&tier=tier_premium',
    );
    final payme = paymeCheckoutUrl(
      merchantId: 'M1',
      orderId: 'ord-2',
      amountUzs: 99900,
      returnUrl: returnUrl,
    );
    final encoded = payme.substring('https://checkout.paycom.uz/'.length);
    expect(utf8.decode(base64.decode(encoded)), endsWith(';c=$returnUrl'));
    final click = clickCheckoutUrl(
      serviceId: 'S1',
      merchantId: 'M2',
      orderId: 'ord-2',
      amountUzs: 99900,
      returnUrl: returnUrl,
    );
    final params = Uri.parse(click).queryParameters;
    expect(params['return_url'], returnUrl);
    expect(params, isNot(contains('tier')));
  });

  group('paymeCheckoutUrl', () {
    test('base64-encodes the merchant params with the amount in tiyin', () {
      final url = paymeCheckoutUrl(
        merchantId: 'M1',
        orderId: 'ord-1',
        amountUzs: 79900,
        returnUrl: 'https://x/paid',
      );
      expect(url.startsWith('https://checkout.paycom.uz/'), isTrue);
      final decoded = utf8.decode(base64.decode(url.split('/').last));
      expect(decoded, 'm=M1;ac.order_id=ord-1;a=7990000;c=https://x/paid');
    });
  });

  group('clickCheckoutUrl', () {
    test('carries the order id as transaction_param, amount in so\'m', () {
      final url = clickCheckoutUrl(
        serviceId: 'S1',
        merchantId: 'M2',
        orderId: 'ord-1',
        amountUzs: 79900,
        returnUrl: 'https://x/paid',
      );
      final u = Uri.parse(url);
      expect(
        '${u.scheme}://${u.host}${u.path}',
        'https://my.click.uz/services/pay',
      );
      expect(u.queryParameters['service_id'], 'S1');
      expect(u.queryParameters['merchant_id'], 'M2');
      expect(u.queryParameters['transaction_param'], 'ord-1');
      expect(u.queryParameters['amount'], '79900');
      expect(u.queryParameters['return_url'], 'https://x/paid');
    });
  });
}

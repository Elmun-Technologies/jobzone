import '../../jobs/domain/job.dart';
import 'listing_tier.dart';
import 'promotion.dart';

/// Same strict ordering as create_listing_order and buy_promotion (0095).
/// Use the actual active catalog and displayed prices, including on wallet-only
/// builds, so the menu never opens a checkout with no way to pay.
List<ListingTierInfo> listingUpgrades({
  required Job job,
  required List<PromotionProduct> catalog,
  required bool hasGateway,
  required num walletBalance,
}) {
  if (job.status != 'open' ||
      job.boostKind == 'premium' ||
      (job.expiresAt != null && !job.expiresAt!.isAfter(DateTime.now()))) {
    return const [];
  }
  final options = <ListingTierInfo>[];
  for (final tier in [ListingTier.brand, ListingTier.premium]) {
    if (tier.name == job.boostKind) continue;
    final product = catalog
        .where((p) => p.code == 'tier_${tier.name}' && p.kind == 'tier')
        .firstOrNull;
    if (product == null || !product.isActive || product.isFree) continue;
    // Mobile checkout accepts integer sums. Never silently round a price.
    if (product.priceUzs != product.priceUzs.toInt()) continue;
    if (!hasGateway && walletBalance < product.priceUzs) continue;
    options.add(
      ListingTierInfo(tier: tier, priceUzs: product.priceUzs.toInt()),
    );
  }
  return options;
}

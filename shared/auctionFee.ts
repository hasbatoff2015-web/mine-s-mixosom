/** Auction sale fee: 2% in basis points. Integer math only. */
export const AUCTION_FEE_BPS = 200;
export const AUCTION_FEE_BPS_DENOMINATOR = 10_000;

/**
 * Fee destroyed on a completed sale. Floors toward zero.
 * Prices below 50 yield 0; there is no minimum 1 Megacoin fee.
 */
export function auctionFee(price: number): number {
  if (!Number.isInteger(price) || !Number.isSafeInteger(price) || price <= 0) return 0;
  return Math.floor((price * AUCTION_FEE_BPS) / AUCTION_FEE_BPS_DENOMINATOR);
}

/** Amount credited to the seller after the destroyed fee. */
export function auctionSellerPayout(price: number): number {
  if (!Number.isInteger(price) || !Number.isSafeInteger(price) || price <= 0) return 0;
  return price - auctionFee(price);
}

export function auctionFeeBreakdown(price: number): {
  readonly price: number;
  readonly fee: number;
  readonly sellerPayout: number;
  readonly feeBps: number;
} {
  const fee = auctionFee(price);
  return {
    price: Number.isInteger(price) ? price : 0,
    fee,
    sellerPayout: Number.isInteger(price) && price > 0 ? price - fee : 0,
    feeBps: AUCTION_FEE_BPS,
  };
}

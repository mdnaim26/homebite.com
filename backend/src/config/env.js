import 'dotenv/config';

const num = (v, d) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d);

export const env = {
  isProd: process.env.NODE_ENV === 'production',
  port: num(process.env.PORT, 3000),
  jwtSecret: process.env.JWT_SECRET,
  jwtExpires: process.env.JWT_EXPIRES_IN || '1d',
  bcryptRounds: num(process.env.BCRYPT_ROUNDS, 12),
  deliveryFee: num(process.env.DELIVERY_FEE, 40),
  freeDeliveryOver: num(process.env.FREE_DELIVERY_OVER, 500),
  riderPayout: num(process.env.RIDER_PAYOUT, 50),
  commissionPercent: num(process.env.COMMISSION_PERCENT, 10),
  defaultRadiusKm: num(process.env.DEFAULT_DELIVERY_RADIUS_KM, 8),
  wallets: {
    bKash: process.env.BKASH_NUMBER || '',
    Nagad: process.env.NAGAD_NUMBER || '',
    Rocket: process.env.ROCKET_NUMBER || ''
  }
};

export function assertEnv() {
  if (!env.jwtSecret || env.jwtSecret.length < 32 || env.jwtSecret.startsWith('REPLACE_')) {
    throw new Error('JWT_SECRET must be set to at least 32 random characters.');
  }
}

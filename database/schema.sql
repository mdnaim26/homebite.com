-- HomeBite database schema (MySQL 8+, InnoDB, utf8mb4)
-- Run with: npm run db:init   (creates the database if the user is allowed to, then all tables)

CREATE TABLE IF NOT EXISTS users (
  user_id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  full_name        VARCHAR(120) NOT NULL,
  email            VARCHAR(190) NOT NULL UNIQUE,
  phone            VARCHAR(20) NULL UNIQUE,
  password_hash    VARCHAR(255) NOT NULL,
  role             ENUM('BUYER','SELLER','DELIVERY_MAN','ADMIN') NOT NULL DEFAULT 'BUYER',
  status           ENUM('ACTIVE','SUSPENDED') NOT NULL DEFAULT 'ACTIVE',
  default_address  VARCHAR(255) NULL,
  default_latitude  DECIMAL(10,7) NULL,
  default_longitude DECIMAL(10,7) NULL,
  last_login_at    DATETIME NULL,
  created_at       TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at       TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_users_role_status (role, status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS seller_profiles (
  seller_id           BIGINT UNSIGNED PRIMARY KEY,
  business_name       VARCHAR(150),
  verification_status ENUM('PENDING','VERIFIED','REJECTED') NOT NULL DEFAULT 'PENDING',
  verified_at         DATETIME NULL,
  FOREIGN KEY (seller_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS delivery_man_profiles (
  delivery_man_id BIGINT UNSIGNED PRIMARY KEY,
  is_available    BOOLEAN NOT NULL DEFAULT FALSE,
  vehicle_type    VARCHAR(60),
  vehicle_number  VARCHAR(30),
  FOREIGN KEY (delivery_man_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS stores (
  store_id           BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  seller_id          BIGINT UNSIGNED NOT NULL UNIQUE,
  store_name         VARCHAR(150) NOT NULL,
  description        TEXT,
  area               VARCHAR(160),
  address            VARCHAR(255),
  latitude           DECIMAL(10,7) NULL,
  longitude          DECIMAL(10,7) NULL,
  delivery_radius_km DECIMAL(5,2) NOT NULL DEFAULT 8,
  approval_status    ENUM('PENDING','APPROVED','REJECTED') NOT NULL DEFAULT 'PENDING',
  is_open            BOOLEAN NOT NULL DEFAULT TRUE,
  rating             DECIMAL(3,2) NOT NULL DEFAULT 0,
  review_count       INT UNSIGNED NOT NULL DEFAULT 0,
  created_at         TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at         TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (seller_id) REFERENCES users(user_id),
  INDEX idx_stores_status_geo (approval_status, latitude, longitude)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS categories (
  category_id   BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  category_name VARCHAR(100) NOT NULL UNIQUE,
  emoji         VARCHAR(16) DEFAULT '🍽'
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS foods (
  food_id     BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  store_id    BIGINT UNSIGNED NOT NULL,
  category_id BIGINT UNSIGNED NULL,
  food_name   VARCHAR(150) NOT NULL,
  description TEXT,
  price       DECIMAL(10,2) NOT NULL,
  old_price   DECIMAL(10,2) NULL,
  available   BOOLEAN NOT NULL DEFAULT TRUE,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  prep_time   VARCHAR(50),
  popular     BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (store_id) REFERENCES stores(store_id) ON DELETE CASCADE,
  FOREIGN KEY (category_id) REFERENCES categories(category_id),
  INDEX idx_foods_store (store_id, is_archived, available),
  CHECK (price >= 0)
) ENGINE=InnoDB;

-- Server-side cart tables kept for ER-diagram parity; the web app currently keeps the cart in the browser.
CREATE TABLE IF NOT EXISTS carts (
  cart_id    BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  buyer_id   BIGINT UNSIGNED NOT NULL UNIQUE,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (buyer_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS cart_items (
  cart_item_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  cart_id      BIGINT UNSIGNED NOT NULL,
  food_id      BIGINT UNSIGNED NOT NULL,
  quantity     INT UNSIGNED NOT NULL,
  UNIQUE KEY uq_cart_food (cart_id, food_id),
  FOREIGN KEY (cart_id) REFERENCES carts(cart_id) ON DELETE CASCADE,
  FOREIGN KEY (food_id) REFERENCES foods(food_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS coupons (
  coupon_id      BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code           VARCHAR(40) NOT NULL UNIQUE,
  discount_type  ENUM('PERCENT','FIXED') NOT NULL,
  discount_value DECIMAL(10,2) NOT NULL,
  min_order      DECIMAL(10,2) NOT NULL DEFAULT 0,
  max_discount   DECIMAL(10,2) NULL,
  usage_limit    INT UNSIGNED NULL,
  used_count     INT UNSIGNED NOT NULL DEFAULT 0,
  expires_at     DATETIME NULL,
  is_active      BOOLEAN NOT NULL DEFAULT TRUE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS customer_orders (
  order_id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_code        VARCHAR(32) NOT NULL UNIQUE,
  buyer_id          BIGINT UNSIGNED NOT NULL,
  store_id          BIGINT UNSIGNED NOT NULL,
  order_type        ENUM('HOME_DELIVERY','SELF_PICKUP') NOT NULL,
  delivery_address  VARCHAR(255) NULL,
  delivery_latitude  DECIMAL(10,7) NULL,
  delivery_longitude DECIMAL(10,7) NULL,
  contact_phone     VARCHAR(20) NOT NULL,
  note              VARCHAR(300) NULL,
  payment_method    VARCHAR(50) NOT NULL,
  subtotal          DECIMAL(10,2) NOT NULL,
  discount_amount   DECIMAL(10,2) NOT NULL DEFAULT 0,
  delivery_fee      DECIMAL(10,2) NOT NULL DEFAULT 0,
  total_amount      DECIMAL(10,2) NOT NULL,
  coupon_code       VARCHAR(40) NULL,
  order_status      ENUM('PENDING','ACCEPTED','REJECTED','PREPARING','READY','ON_THE_WAY','COMPLETED','CANCELLED') NOT NULL DEFAULT 'PENDING',
  created_at        TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at        TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (buyer_id) REFERENCES users(user_id),
  FOREIGN KEY (store_id) REFERENCES stores(store_id),
  INDEX idx_orders_buyer (buyer_id, created_at),
  INDEX idx_orders_store (store_id, order_status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS order_items (
  order_item_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_id      BIGINT UNSIGNED NOT NULL,
  food_id       BIGINT UNSIGNED NOT NULL,
  food_name     VARCHAR(150) NOT NULL,
  unit_price    DECIMAL(10,2) NOT NULL,
  quantity      INT UNSIGNED NOT NULL,
  line_total    DECIMAL(10,2) NOT NULL,
  FOREIGN KEY (order_id) REFERENCES customer_orders(order_id) ON DELETE CASCADE,
  FOREIGN KEY (food_id) REFERENCES foods(food_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS payments (
  payment_id        BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_id          BIGINT UNSIGNED NOT NULL UNIQUE,
  amount            DECIMAL(10,2) NOT NULL,
  commission_amount DECIMAL(10,2) NOT NULL DEFAULT 0,
  method            VARCHAR(50) NOT NULL,
  payment_status    ENUM('PENDING','PAID','FAILED','REFUNDED') NOT NULL DEFAULT 'PENDING',
  transaction_ref   VARCHAR(60) NULL,
  paid_at           DATETIME NULL,
  created_at        TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (order_id) REFERENCES customer_orders(order_id) ON DELETE CASCADE,
  INDEX idx_payments_status (payment_status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS deliveries (
  delivery_id     BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_id        BIGINT UNSIGNED NOT NULL UNIQUE,
  rider_id        BIGINT UNSIGNED NULL,
  delivery_status ENUM('PENDING','ASSIGNED','PICKED_UP','ON_THE_WAY','DELIVERED','CANCELLED') NOT NULL DEFAULT 'PENDING',
  rider_earning   DECIMAL(10,2) NOT NULL DEFAULT 0,
  assigned_at     DATETIME NULL,
  picked_up_at    DATETIME NULL,
  completed_at    DATETIME NULL,
  FOREIGN KEY (order_id) REFERENCES customer_orders(order_id) ON DELETE CASCADE,
  FOREIGN KEY (rider_id) REFERENCES users(user_id),
  INDEX idx_deliveries_rider (rider_id, delivery_status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS delivery_locations (
  location_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  delivery_id BIGINT UNSIGNED NOT NULL,
  latitude    DECIMAL(10,7) NOT NULL,
  longitude   DECIMAL(10,7) NOT NULL,
  recorded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (delivery_id) REFERENCES deliveries(delivery_id) ON DELETE CASCADE,
  INDEX idx_locations_delivery (delivery_id, recorded_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS reviews (
  review_id  BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_id   BIGINT UNSIGNED NOT NULL UNIQUE,
  buyer_id   BIGINT UNSIGNED NOT NULL,
  store_id   BIGINT UNSIGNED NOT NULL,
  rating     TINYINT UNSIGNED NOT NULL,
  comment    VARCHAR(1000),
  is_hidden  BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (order_id) REFERENCES customer_orders(order_id),
  FOREIGN KEY (buyer_id) REFERENCES users(user_id),
  FOREIGN KEY (store_id) REFERENCES stores(store_id),
  INDEX idx_reviews_store (store_id, is_hidden),
  CHECK (rating BETWEEN 1 AND 5)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS notifications (
  notification_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id    BIGINT UNSIGNED NOT NULL,
  title      VARCHAR(160) NOT NULL,
  message    VARCHAR(500) NOT NULL,
  is_read    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
  INDEX idx_notifications_user (user_id, is_read, created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS complaints (
  complaint_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id      BIGINT UNSIGNED NOT NULL,
  order_id     BIGINT UNSIGNED NULL,
  subject      VARCHAR(180) NOT NULL,
  description  VARCHAR(2000) NOT NULL,
  status       ENUM('OPEN','IN_PROGRESS','RESOLVED','REJECTED') NOT NULL DEFAULT 'OPEN',
  resolution   VARCHAR(1000) NULL,
  resolved_at  DATETIME NULL,
  created_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(user_id),
  FOREIGN KEY (order_id) REFERENCES customer_orders(order_id),
  INDEX idx_complaints_status (status)
) ENGINE=InnoDB;

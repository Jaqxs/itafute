-- ITAFUTE PostgreSQL 16 + PostGIS Schema
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "postgis";

CREATE TYPE user_role AS ENUM ('customer', 'seller', 'rider', 'admin');
CREATE TYPE vertical_type AS ENUM ('product', 'rental', 'food', 'service');
CREATE TYPE verification_status AS ENUM ('pending', 'verified', 'suspended');
CREATE TYPE listing_status AS ENUM ('draft', 'active', 'out_of_stock', 'archived');
CREATE TYPE listing_source AS ENUM ('manual', 'csv', 'instagram', 'ai_assisted');

CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  phone VARCHAR(20) UNIQUE NOT NULL,
  email VARCHAR(255) UNIQUE,
  password_hash TEXT NOT NULL,
  role user_role NOT NULL DEFAULT 'customer',
  preferred_lang VARCHAR(5) NOT NULL DEFAULT 'sw',
  status VARCHAR(20) NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE sellers (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  owner_user_id UUID NOT NULL REFERENCES users(id),
  shop_name VARCHAR(150) NOT NULL,
  slug VARCHAR(160) UNIQUE NOT NULL,
  district VARCHAR(80) NOT NULL,
  ward VARCHAR(80),
  geo_point GEOGRAPHY(POINT, 4326),
  instagram_handle VARCHAR(100),
  whatsapp_number VARCHAR(20) NOT NULL,
  tin_or_brela_ref VARCHAR(100),
  verification_status verification_status NOT NULL DEFAULT 'pending',
  return_policy TEXT,
  rating_avg NUMERIC(3,2) NOT NULL DEFAULT 0.00,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE instagram_connections (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  seller_id UUID NOT NULL REFERENCES sellers(id) ON DELETE CASCADE,
  ig_user_id VARCHAR(100) NOT NULL,
  ig_username VARCHAR(100),
  account_type VARCHAR(30) NOT NULL DEFAULT 'BUSINESS',
  auth_mode VARCHAR(30) NOT NULL DEFAULT 'instagram_login',
  scopes_json JSONB NOT NULL DEFAULT '["instagram_business_basic"]'::jsonb,
  access_token_encrypted TEXT NOT NULL,
  token_expires_at TIMESTAMPTZ,
  token_refreshed_at TIMESTAMPTZ,
  last_sync_at TIMESTAMPTZ,
  webhook_subscribed BOOLEAN NOT NULL DEFAULT FALSE,
  auto_sync_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  sync_status VARCHAR(30) NOT NULL DEFAULT 'connected',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE instagram_media_items (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  seller_id UUID NOT NULL REFERENCES sellers(id) ON DELETE CASCADE,
  ig_media_id VARCHAR(120) UNIQUE NOT NULL,
  media_type VARCHAR(30) NOT NULL,
  media_product_type VARCHAR(20) NOT NULL DEFAULT 'FEED',
  caption TEXT,
  media_url TEXT,
  thumbnail_url TEXT,
  permalink TEXT NOT NULL,
  media_timestamp TIMESTAMPTZ NOT NULL,
  copyright_restricted BOOLEAN NOT NULL DEFAULT FALSE,
  ai_processed_at TIMESTAMPTZ,
  extracted_listing_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE categories (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  parent_id UUID REFERENCES categories(id),
  vertical vertical_type NOT NULL DEFAULT 'product',
  name_en VARCHAR(120) NOT NULL,
  name_sw VARCHAR(120) NOT NULL,
  slug VARCHAR(140) UNIQUE NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE listings (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  seller_id UUID NOT NULL REFERENCES sellers(id) ON DELETE CASCADE,
  category_id UUID NOT NULL REFERENCES categories(id),
  vertical vertical_type NOT NULL DEFAULT 'product',
  title VARCHAR(200) NOT NULL,
  description TEXT,
  base_price_tzs BIGINT NOT NULL CHECK (base_price_tzs >= 0),
  discount_price_tzs BIGINT,
  currency CHAR(3) NOT NULL DEFAULT 'TZS',
  status listing_status NOT NULL DEFAULT 'draft',
  source listing_source NOT NULL DEFAULT 'manual',
  is_sponsored BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE product_details (
  listing_id UUID PRIMARY KEY REFERENCES listings(id) ON DELETE CASCADE,
  brand VARCHAR(100),
  condition VARCHAR(20) NOT NULL DEFAULT 'new',
  sku VARCHAR(80),
  canonical_group_id UUID
);

CREATE TABLE listing_variants (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  listing_id UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  size VARCHAR(40),
  color VARCHAR(40),
  price_override_tzs BIGINT,
  stock_qty INT NOT NULL DEFAULT 0
);

CREATE TABLE listing_media (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  listing_id UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  media_kind VARCHAR(20) NOT NULL DEFAULT 'image',
  url TEXT NOT NULL,
  thumbnail_url TEXT,
  permalink TEXT,
  timestamp_sec INT,
  duration_sec INT,
  phash VARCHAR(64),
  embedding_id VARCHAR(128),
  sort_order INT NOT NULL DEFAULT 0
);

CREATE TABLE product_requests (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  customer_id UUID NOT NULL REFERENCES users(id),
  category_id UUID REFERENCES categories(id),
  description_text TEXT NOT NULL,
  reference_image_url TEXT,
  budget_max_tzs BIGINT,
  delivery_required BOOLEAN NOT NULL DEFAULT TRUE,
  district VARCHAR(80) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'open',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE seller_offers (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  request_id UUID NOT NULL REFERENCES product_requests(id) ON DELETE CASCADE,
  seller_id UUID NOT NULL REFERENCES sellers(id),
  offered_price_tzs BIGINT NOT NULL,
  delivery_fee_tzs BIGINT NOT NULL DEFAULT 0,
  eta_minutes INT,
  stock_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  photo_urls_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  status VARCHAR(20) NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Phase 2: Orders, Payments & ITAFUTE Boda
CREATE TABLE riders (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES users(id),
  full_name VARCHAR(150) NOT NULL,
  nida_number_encrypted TEXT NOT NULL,
  license_number VARCHAR(80) NOT NULL,
  plate_number VARCHAR(30) NOT NULL,
  insurance_expiry DATE NOT NULL,
  is_online BOOLEAN NOT NULL DEFAULT FALSE,
  verification_status verification_status NOT NULL DEFAULT 'pending'
);

CREATE TABLE audit_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  actor_id UUID REFERENCES users(id),
  action VARCHAR(100) NOT NULL,
  entity_type VARCHAR(60) NOT NULL,
  entity_id UUID,
  diff_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ITAFUTE Creator Marketplace & Creator Studio
CREATE TABLE creators (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID REFERENCES users(id),
  display_name VARCHAR(150) NOT NULL,
  handle VARCHAR(80) UNIQUE NOT NULL,
  bio TEXT NOT NULL DEFAULT '',
  avatar_url TEXT,
  location VARCHAR(120) NOT NULL DEFAULT 'Dar es Salaam',
  district VARCHAR(80) NOT NULL DEFAULT 'Kinondoni',
  instagram_url TEXT,
  tiktok_url TEXT,
  youtube_url TEXT,
  followers_count INT NOT NULL DEFAULT 0,
  engagement_rate NUMERIC(5,2) NOT NULL DEFAULT 0,
  stats_source VARCHAR(20) NOT NULL DEFAULT 'self_reported',
  verification_status verification_status NOT NULL DEFAULT 'pending',
  categories_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  services_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  starting_price_tzs BIGINT NOT NULL DEFAULT 0,
  availability VARCHAR(20) NOT NULL DEFAULT 'available',
  sample_video_url TEXT,
  portfolio_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  subscription_tier VARCHAR(20) NOT NULL DEFAULT 'free',
  payout_method VARCHAR(30),
  payout_account TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE creator_campaigns (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  seller_id UUID NOT NULL REFERENCES sellers(id),
  title VARCHAR(200) NOT NULL,
  product_or_service VARCHAR(200) NOT NULL,
  category VARCHAR(60) NOT NULL,
  objective TEXT NOT NULL,
  brief_text TEXT NOT NULL,
  reference_video_url TEXT,
  reference_thumb_url TEXT,
  key_instructions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  required_hashtags_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  deliverables_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  creators_required INT NOT NULL DEFAULT 1,
  total_budget_tzs BIGINT NOT NULL,
  commission_rate_pct NUMERIC(5,2) NOT NULL DEFAULT 10.00,
  platform_commission_tzs BIGINT NOT NULL,
  creators_pool_tzs BIGINT NOT NULL,
  payment_status VARCHAR(20) NOT NULL DEFAULT 'unpaid',
  payment_method VARCHAR(30),
  payment_provider_ref VARCHAR(120),
  status VARCHAR(30) NOT NULL DEFAULT 'awaiting_payment',
  start_date DATE,
  end_date DATE,
  submission_deadline DATE,
  is_sponsored BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE campaign_invites (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  campaign_id UUID NOT NULL REFERENCES creator_campaigns(id) ON DELETE CASCADE,
  creator_id UUID NOT NULL REFERENCES creators(id),
  proposed_fee_tzs BIGINT NOT NULL,
  negotiated_fee_tzs BIGINT,
  status VARCHAR(30) NOT NULL DEFAULT 'invitation_pending',
  submitted_video_url TEXT,
  submitted_thumb_url TEXT,
  publication_url TEXT,
  revision_feedback TEXT,
  payout_status VARCHAR(20) NOT NULL DEFAULT 'pending',
  payout_ref VARCHAR(120),
  metrics_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==============================================================================
-- MAPAJUDA ANGOLA — NEON POSTGRESQL + BETTER AUTH PRODUCTION SCHEMA
-- Plataforma Aberta de Ajuda Social e Solidariedade Comunitária em Angola
-- Compatível diretamente com Neon PostgreSQL (neon.tech) + Vercel Serverless
-- Idempotente: pode ser executado várias vezes sem erros no Neon SQL Editor.
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ==============================================================================
-- 1. BETTER AUTH — TABELAS DE AUTENTICAÇÃO E SESSÕES
-- ==============================================================================
CREATE TABLE IF NOT EXISTS "user" (
  "id" TEXT PRIMARY KEY,
  "name" TEXT NOT NULL,
  "email" TEXT NOT NULL UNIQUE,
  "emailVerified" BOOLEAN NOT NULL DEFAULT FALSE,
  "image" TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "session" (
  "id" TEXT PRIMARY KEY,
  "expiresAt" TIMESTAMPTZ NOT NULL,
  "token" TEXT NOT NULL UNIQUE,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "ipAddress" TEXT,
  "userAgent" TEXT,
  "userId" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "account" (
  "id" TEXT PRIMARY KEY,
  "accountId" TEXT NOT NULL,
  "providerId" TEXT NOT NULL,
  "userId" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "accessToken" TEXT,
  "refreshToken" TEXT,
  "idToken" TEXT,
  "accessTokenExpiresAt" TIMESTAMPTZ,
  "refreshTokenExpiresAt" TIMESTAMPTZ,
  "scope" TEXT,
  "password" TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "verification" (
  "id" TEXT PRIMARY KEY,
  "identifier" TEXT NOT NULL,
  "value" TEXT NOT NULL,
  "expiresAt" TIMESTAMPTZ NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "idx_ba_session_user_id" ON "session"("userId");
CREATE INDEX IF NOT EXISTS "idx_ba_session_token" ON "session"("token");
CREATE INDEX IF NOT EXISTS "idx_ba_account_user_id" ON "account"("userId");
CREATE INDEX IF NOT EXISTS "idx_ba_verification_identifier" ON "verification"("identifier");

-- ==============================================================================
-- 2. ESTADO OPERACIONAL DA API SERVERLESS (NEON HTTP)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS mapajuda_app_state (
  id TEXT PRIMARY KEY,
  state JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==============================================================================
-- 3. ENUMS DE DOMÍNIO SOCIAL (APENAS AJUDA SOCIAL)
-- ==============================================================================
DO $$ BEGIN
  CREATE TYPE social_category_enum AS ENUM (
    'alimentacao',
    'agua',
    'energia',
    'saude',
    'habitacao',
    'educacao',
    'emprego',
    'vulneraveis'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE urgency_level_enum AS ENUM ('low', 'normal', 'high', 'urgent');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE request_status_enum AS ENUM (
    'pending_review',
    'approved',
    'matched',
    'in_progress',
    'fulfilled',
    'cancelled',
    'expired',
    'rejected'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ==============================================================================
-- 4. TABELAS RELACIONAIS DE DOMÍNIO SOCIAL
-- ==============================================================================
CREATE TABLE IF NOT EXISTS organizations (
  id TEXT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  org_type VARCHAR(50) NOT NULL,
  description TEXT,
  phone VARCHAR(50) NOT NULL,
  whatsapp VARCHAR(50),
  email VARCHAR(255),
  province_name VARCHAR(100) NOT NULL,
  municipality_name VARCHAR(100) NOT NULL,
  address TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  registration_number VARCHAR(100),
  verification_status VARCHAR(30) DEFAULT 'verified',
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS help_requests (
  id TEXT PRIMARY KEY,
  category social_category_enum NOT NULL DEFAULT 'alimentacao',
  beneficiary_type VARCHAR(30) NOT NULL DEFAULT 'family',
  safe_display_name VARCHAR(150) NOT NULL,
  household_total INT NOT NULL DEFAULT 1,
  children_count INT NOT NULL DEFAULT 0,
  elderly_count INT NOT NULL DEFAULT 0,
  urgency urgency_level_enum NOT NULL DEFAULT 'high',
  needs_categories TEXT[] NOT NULL,
  notes TEXT,
  province_name VARCHAR(100) NOT NULL,
  municipality_name VARCHAR(100) NOT NULL,
  neighborhood_name VARCHAR(150),
  public_lat DOUBLE PRECISION NOT NULL,
  public_lng DOUBLE PRECISION NOT NULL,
  status request_status_enum NOT NULL DEFAULT 'approved',
  contact_phone_masked VARCHAR(60) NOT NULL,
  matched_org_id TEXT REFERENCES organizations(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS support_points (
  id TEXT PRIMARY KEY,
  category social_category_enum NOT NULL DEFAULT 'alimentacao',
  organization_id TEXT REFERENCES organizations(id) ON DELETE SET NULL,
  organization_name VARCHAR(255) NOT NULL,
  name VARCHAR(255) NOT NULL,
  address_approx TEXT NOT NULL,
  province_name VARCHAR(100) NOT NULL,
  municipality_name VARCHAR(100) NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  days_of_week VARCHAR(120) NOT NULL,
  operating_hours VARCHAR(120) NOT NULL,
  support_type TEXT NOT NULL,
  capacity_per_day VARCHAR(100),
  contact_phone VARCHAR(50),
  instructions TEXT,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS community_surplus (
  id TEXT PRIMARY KEY,
  category social_category_enum NOT NULL DEFAULT 'alimentacao',
  company_name VARCHAR(255) NOT NULL,
  title VARCHAR(255) NOT NULL,
  description TEXT,
  quantity NUMERIC(10, 2) NOT NULL,
  unit VARCHAR(30) NOT NULL,
  pickup_window VARCHAR(150) NOT NULL,
  province_name VARCHAR(100) NOT NULL,
  municipality_name VARCHAR(100) NOT NULL,
  address TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  status VARCHAR(30) DEFAULT 'available',
  reserved_by_org_name VARCHAR(255),
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS campaigns (
  id TEXT PRIMARY KEY,
  category social_category_enum NOT NULL DEFAULT 'alimentacao',
  organization_id TEXT REFERENCES organizations(id) ON DELETE SET NULL,
  title VARCHAR(255) NOT NULL,
  description TEXT NOT NULL,
  financial_goal NUMERIC(14, 2) DEFAULT 0,
  financial_raised NUMERIC(14, 2) DEFAULT 0,
  currency VARCHAR(10) DEFAULT 'AOA',
  province_name VARCHAR(100) NOT NULL,
  municipality_name VARCHAR(100) NOT NULL,
  status VARCHAR(30) DEFAULT 'active',
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS donations (
  id TEXT PRIMARY KEY,
  donor_name VARCHAR(150) NOT NULL,
  campaign_id TEXT REFERENCES campaigns(id) ON DELETE SET NULL,
  donation_type VARCHAR(30) NOT NULL DEFAULT 'financial',
  amount NUMERIC(14, 2),
  currency VARCHAR(10) DEFAULT 'AOA',
  payment_method VARCHAR(50),
  transaction_reference VARCHAR(100),
  status VARCHAR(30) DEFAULT 'paid',
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS volunteers (
  id TEXT PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  phone VARCHAR(50) NOT NULL,
  email VARCHAR(255),
  province_name VARCHAR(100) NOT NULL,
  municipality_name VARCHAR(100) NOT NULL,
  radius_km INT DEFAULT 10,
  interests TEXT[] NOT NULL,
  has_vehicle BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  organization_name VARCHAR(200),
  email VARCHAR(255) UNIQUE NOT NULL,
  phone VARCHAR(50) NOT NULL,
  role VARCHAR(30) NOT NULL DEFAULT 'cidadao',
  province_name VARCHAR(100) NOT NULL,
  municipality_name VARCHAR(100) NOT NULL,
  registration_code VARCHAR(100),
  password_hash TEXT NOT NULL DEFAULT '',
  verified BOOLEAN DEFAULT false,
  suspended BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS help_groups (
  id TEXT PRIMARY KEY,
  category social_category_enum NOT NULL DEFAULT 'alimentacao',
  name VARCHAR(200) NOT NULL,
  description TEXT NOT NULL,
  organizer_name VARCHAR(150) NOT NULL,
  organizer_role VARCHAR(30) NOT NULL DEFAULT 'cidadao',
  province_name VARCHAR(100) NOT NULL,
  municipality_name VARCHAR(100) NOT NULL,
  meeting_point VARCHAR(255) NOT NULL,
  items_collecting TEXT[] NOT NULL,
  whatsapp_link VARCHAR(255),
  members_count INT DEFAULT 1,
  status VARCHAR(20) DEFAULT 'active',
  created_at TIMESTAMPTZ DEFAULT now()
);

-- ==============================================================================
-- 5. ÍNDICES DE DESEMPENHO
-- ==============================================================================
CREATE INDEX IF NOT EXISTS idx_help_requests_province ON help_requests(province_name);
CREATE INDEX IF NOT EXISTS idx_help_requests_category ON help_requests(category);
CREATE INDEX IF NOT EXISTS idx_help_requests_status ON help_requests(status);
CREATE INDEX IF NOT EXISTS idx_support_points_province ON support_points(province_name);
CREATE INDEX IF NOT EXISTS idx_support_points_category ON support_points(category);
CREATE INDEX IF NOT EXISTS idx_help_groups_province ON help_groups(province_name);
CREATE INDEX IF NOT EXISTS idx_accounts_role ON accounts(role);

require('dotenv').config();
const { pool } = require('./db');
const logger = require('./logger');

const migrate = async () => {
  const client = await pool.connect();
  try {
    logger.info('Running migration v2...');
    await client.query(`
      CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

      CREATE TABLE IF NOT EXISTS users (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        phone VARCHAR(15) UNIQUE NOT NULL,
        name VARCHAR(100),
        email VARCHAR(255) UNIQUE,
        wallet_balance DECIMAL(12,2) DEFAULT 0.00,
        total_games INTEGER DEFAULT 0,
        total_wins INTEGER DEFAULT 0,
        total_winnings DECIMAL(12,2) DEFAULT 0.00,
        is_blocked BOOLEAN DEFAULT FALSE,
        is_admin BOOLEAN DEFAULT FALSE,
        kyc_verified BOOLEAN DEFAULT FALSE,
        pan_number VARCHAR(10),
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS otps (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        phone VARCHAR(15) NOT NULL,
        otp VARCHAR(6) NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL,
        verified BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS questions (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        question_text TEXT NOT NULL,
        option_a TEXT NOT NULL,
        option_b TEXT NOT NULL,
        option_c TEXT NOT NULL,
        option_d TEXT NOT NULL,
        correct_option CHAR(1) NOT NULL CHECK (correct_option IN ('A','B','C','D')),
        category VARCHAR(50) DEFAULT 'general',
        difficulty VARCHAR(20) DEFAULT 'medium' CHECK (difficulty IN ('easy','medium','hard')),
        difficulty_weight DECIMAL(3,2) DEFAULT 1.00,
        is_active BOOLEAN DEFAULT TRUE,
        created_by UUID REFERENCES users(id),
        created_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS games (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        title VARCHAR(200) NOT NULL,
        entry_fee DECIMAL(10,2) DEFAULT 50.00,
        prize_pool DECIMAL(12,2) DEFAULT 0.00,
        platform_fee_pool DECIMAL(12,2) DEFAULT 0.00,
        max_players INTEGER DEFAULT 100,
        min_players INTEGER DEFAULT 2,
        current_players INTEGER DEFAULT 0,
        status VARCHAR(20) DEFAULT 'WAITING' CHECK (status IN ('WAITING','PAYMENT','LIVE','ENDED','CANCELLED')),
        starts_at TIMESTAMPTZ,
        ended_at TIMESTAMPTZ,
        winner_id UUID REFERENCES users(id),
        platform_fee_percent DECIMAL(5,2) DEFAULT 15.00,
        created_by UUID REFERENCES users(id),
        question_ids UUID[],
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS game_participants (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        game_id UUID REFERENCES games(id) ON DELETE CASCADE,
        user_id UUID REFERENCES users(id),
        score INTEGER DEFAULT 0,
        time_taken INTEGER DEFAULT 0,
        rank INTEGER,
        winnings DECIMAL(10,2) DEFAULT 0.00,
        payment_status VARCHAR(20) DEFAULT 'PENDING' CHECK (payment_status IN ('PENDING','PAID','REFUNDED')),
        joined_at TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE(game_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS submissions (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        game_id UUID REFERENCES games(id) ON DELETE CASCADE,
        user_id UUID REFERENCES users(id),
        question_id UUID REFERENCES questions(id),
        selected_option CHAR(1) CHECK (selected_option IN ('A','B','C','D')),
        is_correct BOOLEAN,
        time_taken_ms INTEGER,
        submitted_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS transactions (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        user_id UUID REFERENCES users(id),
        type VARCHAR(30) NOT NULL CHECK (type IN ('DEPOSIT','WITHDRAWAL','GAME_ENTRY','GAME_WIN','REFUND','PLATFORM_FEE')),
        amount DECIMAL(12,2) NOT NULL,
        status VARCHAR(20) DEFAULT 'PENDING' CHECK (status IN ('PENDING','SUCCESS','FAILED')),
        razorpay_order_id VARCHAR(100),
        razorpay_payment_id VARCHAR(100) UNIQUE,
        razorpay_signature VARCHAR(255),
        reference_id UUID,
        note TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS withdrawal_requests (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        transaction_id UUID REFERENCES transactions(id),
        user_id UUID REFERENCES users(id),
        upi_id VARCHAR(200) NOT NULL,
        amount DECIMAL(12,2) NOT NULL,
        status VARCHAR(20) DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED','PROCESSING','DONE')),
        admin_note TEXT,
        processed_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_users_phone ON users(phone);
      CREATE INDEX IF NOT EXISTS idx_games_status ON games(status);
      CREATE INDEX IF NOT EXISTS idx_participants_game ON game_participants(game_id);
      CREATE INDEX IF NOT EXISTS idx_participants_user ON game_participants(user_id);
      CREATE INDEX IF NOT EXISTS idx_submissions_game_user ON submissions(game_id, user_id);
      CREATE INDEX IF NOT EXISTS idx_transactions_user ON transactions(user_id);
      CREATE INDEX IF NOT EXISTS idx_transactions_rzp_pay ON transactions(razorpay_payment_id);
      CREATE INDEX IF NOT EXISTS idx_withdrawal_status ON withdrawal_requests(status);

      CREATE OR REPLACE FUNCTION update_updated_at_column()
      RETURNS TRIGGER AS $$ BEGIN NEW.updated_at = NOW(); RETURN NEW; END; $$ LANGUAGE plpgsql;

      DROP TRIGGER IF EXISTS trg_users_upd ON users;
      CREATE TRIGGER trg_users_upd BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
      DROP TRIGGER IF EXISTS trg_games_upd ON games;
      CREATE TRIGGER trg_games_upd BEFORE UPDATE ON games FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
      DROP TRIGGER IF EXISTS trg_txn_upd ON transactions;
      CREATE TRIGGER trg_txn_upd BEFORE UPDATE ON transactions FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
    `);
    logger.info('✅ Migration v2 complete');
  } catch (err) {
    logger.error('❌ Migration failed:', err);
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
};

migrate().catch(console.error);

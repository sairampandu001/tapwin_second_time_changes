#!/bin/bash
# deploy.sh — TapWin v2 production deploy
# Usage: bash deploy.sh [full|update|frontend|backend]
# FIX 1: No hardcoded passwords — generated securely

set -euo pipefail

APP_DIR="/var/www/tapwin"
LOG_DIR="/var/log/tapwin"
DEPLOY_TYPE=${1:-update}

RED='\033[0;31m'; GREEN='\033[0;32m'; CYAN='\033[0;36m'; YELLOW='\033[1;33m'; NC='\033[0m'

log()  { echo -e "${CYAN}[$(date '+%H:%M:%S')] $1${NC}"; }
ok()   { echo -e "${GREEN}✅ $1${NC}"; }
warn() { echo -e "${YELLOW}⚠️  $1${NC}"; }
fail() { echo -e "${RED}❌ $1${NC}"; exit 1; }

log "🚀 TapWin v2 Deploy — Mode: ${DEPLOY_TYPE}"

mkdir -p $LOG_DIR
sudo chown ubuntu:ubuntu $LOG_DIR 2>/dev/null || true

# ── FULL (first-time setup) ─────────────────────────────────────────
if [ "$DEPLOY_TYPE" = "full" ]; then
  log "Installing Node.js 20..."
  curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
  sudo apt-get install -y nodejs

  log "Installing PostgreSQL..."
  sudo apt install -y postgresql postgresql-contrib
  sudo systemctl enable postgresql && sudo systemctl start postgresql

  log "Installing Redis..."
  sudo apt install -y redis-server
  sudo systemctl enable redis && sudo systemctl start redis
  # Secure Redis — bind to localhost only
  sudo sed -i 's/^# bind 127.0.0.1/bind 127.0.0.1/' /etc/redis/redis.conf
  sudo sed -i 's/^protected-mode no/protected-mode yes/' /etc/redis/redis.conf
  # Set Redis password
  REDIS_PASS=$(openssl rand -base64 24)
  sudo sed -i "s/^# requirepass foobared/requirepass ${REDIS_PASS}/" /etc/redis/redis.conf
  sudo systemctl restart redis
  echo ""
  warn "SAVE THIS REDIS PASSWORD: ${REDIS_PASS}"
  warn "Add to backend .env: REDIS_PASSWORD=${REDIS_PASS}"
  echo ""

  log "Installing Nginx..."
  sudo apt install -y nginx
  sudo systemctl enable nginx

  log "Installing PM2..."
  sudo npm install -g pm2

  log "Installing Certbot..."
  sudo apt install -y certbot python3-certbot-nginx

  # ── FIX 1: Secure DB password generated here — never hardcoded ──
  log "Setting up PostgreSQL..."
  DB_PASS=$(openssl rand -base64 24 | tr -d '/+=' | head -c 32)
  JWT_SECRET=$(openssl rand -base64 64)

  sudo -u postgres psql -c "CREATE USER tapwin WITH PASSWORD '${DB_PASS}';" 2>/dev/null || \
    sudo -u postgres psql -c "ALTER USER tapwin WITH PASSWORD '${DB_PASS}';"
  sudo -u postgres psql -c "CREATE DATABASE tapwin OWNER tapwin;" 2>/dev/null || true
  sudo -u postgres psql -c "GRANT ALL PRIVILEGES ON DATABASE tapwin TO tapwin;" 2>/dev/null || true

  # Harden PostgreSQL
  sudo -u postgres psql -c "REVOKE CONNECT ON DATABASE tapwin FROM PUBLIC;"
  sudo -u postgres psql -c "GRANT CONNECT ON DATABASE tapwin TO tapwin;"

  echo ""
  echo -e "${GREEN}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
  echo -e "${YELLOW}SAVE THESE SECRETS — shown only once:${NC}"
  echo ""
  echo "DATABASE_URL=postgresql://tapwin:${DB_PASS}@localhost:5432/tapwin"
  echo "JWT_SECRET=${JWT_SECRET}"
  echo "REDIS_PASSWORD=${REDIS_PASS}"
  echo ""
  echo -e "${GREEN}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
  echo ""

  # Write .env template (without secrets — admin must fill manually)
  cat > ${APP_DIR}/backend/.env << ENVEOF
NODE_ENV=production
PORT=5000
FRONTEND_URL=https://yourdomain.com

# FILL THESE IN:
DATABASE_URL=postgresql://tapwin:FILL_IN@localhost:5432/tapwin
REDIS_HOST=127.0.0.1
REDIS_PORT=6379
REDIS_PASSWORD=FILL_IN

JWT_SECRET=FILL_IN

RAZORPAY_KEY_ID=rzp_live_FILL_IN
RAZORPAY_KEY_SECRET=FILL_IN

LOG_LEVEL=info
ENVEOF

  warn "Fill in ${APP_DIR}/backend/.env with the secrets shown above before continuing."
  read -p "Press ENTER once .env is filled in..." _

  ok "Full setup complete"
fi

# ── BACKEND ─────────────────────────────────────────────────────────
if [[ "$DEPLOY_TYPE" =~ ^(full|update|backend)$ ]]; then
  log "Deploying backend..."
  cd ${APP_DIR}/backend
  npm install --production

  if [ "$DEPLOY_TYPE" = "full" ]; then
    log "Running migrations..."
    NODE_ENV=production node config/migrate.js
    NODE_ENV=production node config/seed.js
    ok "DB migrated and seeded"
  fi

  pm2 restart tapwin-api 2>/dev/null || \
    pm2 start server.js --name tapwin-api -i max --env production \
      --log ${LOG_DIR}/api.log --error ${LOG_DIR}/api-err.log
  ok "Backend deployed"
fi

# ── FRONTEND ─────────────────────────────────────────────────────────
if [[ "$DEPLOY_TYPE" =~ ^(full|update|frontend)$ ]]; then
  log "Building frontend..."
  cd ${APP_DIR}/frontend
  npm install
  npm run build

  pm2 restart tapwin-web 2>/dev/null || \
    pm2 start npm --name tapwin-web -- start \
      --log ${LOG_DIR}/web.log --error ${LOG_DIR}/web-err.log
  ok "Frontend deployed"
fi

# ── NGINX ────────────────────────────────────────────────────────────
if [ "$DEPLOY_TYPE" = "full" ]; then
  log "Configuring Nginx..."
  sudo cp ${APP_DIR}/tapwin.nginx.conf /etc/nginx/sites-available/tapwin
  sudo ln -sf /etc/nginx/sites-available/tapwin /etc/nginx/sites-enabled/tapwin
  sudo rm -f /etc/nginx/sites-enabled/default
  sudo nginx -t && sudo systemctl reload nginx
  ok "Nginx configured"

  warn "Next: sudo certbot --nginx -d yourdomain.com -d api.yourdomain.com"
fi

pm2 save

echo ""
echo -e "${GREEN}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo -e "${GREEN}🎮 TAPWIN v2 DEPLOYED${NC}"
echo -e "${GREEN}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
pm2 list

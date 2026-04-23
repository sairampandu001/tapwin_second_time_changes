# 🎮 Buciiii TapWin – Real Money Quiz Platform

A production-ready, full-stack real-money skill-based quiz battle platform built with Next.js 14, Node.js, PostgreSQL, Socket.io, and Razorpay.

---

## 📁 Project Structure

```
tapwin/
├── frontend/                   # Next.js 14 App
│   ├── app/
│   │   ├── page.tsx            # Landing page (3D Three.js hero)
│   │   ├── login/page.tsx      # OTP login flow
│   │   ├── lobby/page.tsx      # Game lobby with live updates
│   │   ├── quiz/[id]/page.tsx  # Quiz engine (anti-cheat, timer)
│   │   ├── results/[id]/page.tsx # Leaderboard + winnings
│   │   ├── wallet/page.tsx     # Deposit, withdraw, history
│   │   ├── admin/page.tsx      # Admin panel
│   │   ├── terms/page.tsx      # Legal pages
│   │   └── globals.css         # Neon cyberpunk styles
│   ├── store/authStore.ts      # Zustand auth store (persisted)
│   ├── lib/
│   │   ├── api.ts              # Axios client w/ JWT interceptor
│   │   └── socket.ts           # Socket.io singleton
│   ├── public/manifest.json    # PWA manifest
│   ├── next.config.js          # Next.js + PWA config
│   └── tailwind.config.js      # Neon design tokens
│
└── backend/                    # Node.js + Express
    ├── server.js               # Main server + Socket.io
    ├── config/
    │   ├── db.js               # PostgreSQL pool + helpers
    │   ├── migrate.js          # Database schema migration
    │   └── logger.js           # Winston logger
    ├── middleware/
    │   └── auth.js             # JWT authenticate middleware
    ├── routes/
    │   ├── auth.js             # OTP login, profile
    │   ├── games.js            # Game CRUD + join + leaderboard
    │   ├── quiz.js             # Questions + answer submission
    │   ├── wallet.js           # Balance + transactions + withdraw
    │   ├── payment.js          # Razorpay order + verify
    │   ├── admin.js            # Admin: games, questions, users
    │   └── users.js            # Public profiles + leaderboard
    └── socket/
        └── gameSocket.js       # WebSocket game room handlers
```

---

## ⚡ Quick Start (Local Development)

### Prerequisites
- Node.js 18+
- PostgreSQL 14+
- Razorpay Test Account (free at razorpay.com)

### 1. Clone & Setup

```bash
git clone <repo-url> tapwin
cd tapwin
```

### 2. Backend Setup

```bash
cd backend
npm install

# Copy environment config
cp .env.example .env
# Edit .env with your values (see Environment Variables section below)

# Create PostgreSQL database
psql -U postgres -c "CREATE DATABASE tapwin;"

# Run migrations
node config/migrate.js

# Seed sample questions (optional)
node config/seed.js

# Start development server
npm run dev
```

### 3. Frontend Setup

```bash
cd frontend
npm install

# Copy environment config
cp .env.example .env.local
# Edit .env.local with your values

# Start development server
npm run dev
```

Frontend runs on http://localhost:3000
Backend runs on http://localhost:5000

---

## 🔑 Environment Variables

### Backend (.env)

```env
NODE_ENV=development
PORT=5000
FRONTEND_URL=http://localhost:3000

# PostgreSQL connection string
DATABASE_URL=postgresql://postgres:password@localhost:5432/tapwin

# JWT - use a strong 64+ char random string
JWT_SECRET=your-super-secret-jwt-key-change-in-production-must-be-64-chars-minimum

# Razorpay credentials (get from razorpay.com dashboard)
RAZORPAY_KEY_ID=rzp_test_xxxxxxxxxxxx
RAZORPAY_KEY_SECRET=your_razorpay_key_secret

LOG_LEVEL=info
```

### Frontend (.env.local)

```env
NEXT_PUBLIC_API_URL=http://localhost:5000
NEXT_PUBLIC_SOCKET_URL=http://localhost:5000
NEXT_PUBLIC_RAZORPAY_KEY=rzp_test_xxxxxxxxxxxx
```

---

## 🗄️ Database Schema

### Tables
| Table | Description |
|-------|-------------|
| `users` | Player accounts, wallet balance, stats |
| `otps` | OTP verification records |
| `questions` | Quiz question bank |
| `games` | Game sessions with status lifecycle |
| `game_participants` | Player-game relationships, scores, ranks |
| `submissions` | Individual question answers |
| `transactions` | All financial transactions |

### Game Lifecycle
```
WAITING → PAYMENT → LIVE → ENDED
```
- **WAITING**: Game created, players can join
- **PAYMENT**: Entry fee collection window
- **LIVE**: Quiz is active, questions served
- **ENDED**: Results calculated, prizes distributed

---

## 🔌 API Reference

### Authentication
```
POST /api/auth/send-otp     { phone }
POST /api/auth/verify-otp   { phone, otp, name? }
GET  /api/auth/me           [Bearer token]
PUT  /api/auth/profile      { name?, email? }
```

### Games
```
GET  /api/games                         List active games
GET  /api/games/live-stats              Platform statistics
GET  /api/games/:id                     Game details
POST /api/games/:id/join                Join + pay entry fee
GET  /api/games/:id/leaderboard         Results leaderboard
GET  /api/games/:id/my-result           Current user's result
```

### Quiz
```
GET  /api/quiz/:gameId/questions        Shuffled questions (LIVE only)
POST /api/quiz/:gameId/submit           Submit all answers
```

### Wallet & Payments
```
GET  /api/wallet/balance                Current balance
GET  /api/wallet/transactions           Transaction history
POST /api/wallet/withdraw               Initiate withdrawal
POST /api/payment/create-order          Create Razorpay order
POST /api/payment/verify                Verify + credit wallet
```

### Admin (requires is_admin: true)
```
GET  /api/admin/dashboard               Platform statistics
GET  /api/admin/users                   User list
PATCH /api/admin/users/:id/block        Block/unblock user
GET  /api/admin/questions               Question bank
POST /api/admin/questions               Add question
POST /api/admin/questions/bulk          Bulk add questions
GET  /api/admin/games                   All games
POST /api/admin/games                   Create game
POST /api/admin/games/:id/start         Start game (goes LIVE)
POST /api/admin/games/:id/end           End game + pay prizes
```

---

## 🔐 Security Features

| Feature | Implementation |
|---------|---------------|
| Authentication | JWT (30-day expiry) |
| Rate Limiting | 500 req/15min global, 20 req/15min auth |
| Input Validation | express-validator on all routes |
| SQL Injection | Parameterized queries via pg |
| Helmet | Security headers |
| CORS | Configured for frontend domain only |
| Tab Detection | WebSocket event on visibilitychange |
| One attempt | DB unique constraint (game_id, user_id) |
| Shuffle | Per-user deterministic question shuffle |
| Payment verify | Razorpay HMAC signature verification |

### First Admin User
After running migrations, manually set a user as admin:
```sql
UPDATE users SET is_admin = TRUE WHERE phone = '9999999999';
```

---

## 🌐 WebSocket Events

### Client → Server
| Event | Payload | Description |
|-------|---------|-------------|
| `join_game` | `gameId` | Join a game room |
| `leave_game` | `gameId` | Leave a game room |
| `tab_hidden` | `{ gameId }` | Anti-cheat tab detection |
| `ping` | — | Latency check |

### Server → Client
| Event | Payload | Description |
|-------|---------|-------------|
| `game_started` | `{ gameId }` | Game went LIVE |
| `game_ended` | `{ gameId, winnerId }` | Game ended |
| `game_status_change` | `{ gameId, status }` | Any status change |
| `player_count` | `{ count, gameId }` | Room player count |
| `score_update` | `{ userId, score }` | Live score update |
| `live_stats` | `{ total_users, ... }` | Platform stats (30s) |
| `warning` | `{ message }` | Anti-cheat warning |

---

## 📱 PWA Setup

Generate icons at https://realfavicongenerator.net and place in `frontend/public/icons/`:
```
icon-72x72.png
icon-96x96.png
icon-128x128.png
icon-144x144.png
icon-152x152.png
icon-192x192.png  (maskable)
icon-384x384.png
icon-512x512.png  (maskable)
```

---

## 🚀 AWS EC2 Deployment Guide

### Step 1: Launch EC2 Instance
- **AMI**: Ubuntu 22.04 LTS
- **Type**: t3.medium (minimum for 1000 concurrent users)
- **Storage**: 20GB SSD
- **Security Group**: Open ports 22, 80, 443, 5000

### Step 2: Server Setup
```bash
# SSH into your instance
ssh -i your-key.pem ubuntu@your-ec2-ip

# Update system
sudo apt update && sudo apt upgrade -y

# Install Node.js 20
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs

# Install PostgreSQL
sudo apt install postgresql postgresql-contrib -y
sudo systemctl enable postgresql
sudo systemctl start postgresql

# Install Nginx
sudo apt install nginx -y
sudo systemctl enable nginx

# Install PM2
sudo npm install -g pm2

# Install Certbot (SSL)
sudo apt install certbot python3-certbot-nginx -y
```

### Step 3: Database Setup
```bash
sudo -u postgres psql -c "CREATE USER tapwin WITH PASSWORD 'strongpassword';"
sudo -u postgres psql -c "CREATE DATABASE tapwin OWNER tapwin;"
sudo -u postgres psql -c "GRANT ALL PRIVILEGES ON DATABASE tapwin TO tapwin;"
```

### Step 4: Deploy Backend
```bash
# Create app directory
sudo mkdir -p /var/www/tapwin
sudo chown ubuntu:ubuntu /var/www/tapwin

# Clone your repo
cd /var/www/tapwin
git clone <your-repo-url> .

# Backend setup
cd backend
npm install --production
cp .env.example .env
nano .env  # Fill in production values

# Run migrations
NODE_ENV=production node config/migrate.js

# Start with PM2
pm2 start server.js --name tapwin-api -i max
pm2 startup
pm2 save
```

### Step 5: Deploy Frontend
```bash
cd /var/www/tapwin/frontend
npm install
cp .env.example .env.local
nano .env.local  # Set production API URLs

npm run build

# Start with PM2
pm2 start npm --name tapwin-web -- start
pm2 save
```

### Step 6: Nginx Configuration
```bash
sudo nano /etc/nginx/sites-available/tapwin
```

```nginx
# API Backend
server {
    listen 80;
    server_name api.yourdomain.com;

    location / {
        proxy_pass http://localhost:5000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_cache_bypass $http_upgrade;
        proxy_read_timeout 86400;
    }
}

# Frontend
server {
    listen 80;
    server_name yourdomain.com www.yourdomain.com;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
    }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/tapwin /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx

# SSL
sudo certbot --nginx -d yourdomain.com -d api.yourdomain.com
```

### Step 7: Production Environment Variables

Update `.env` in backend:
```env
NODE_ENV=production
FRONTEND_URL=https://yourdomain.com
DATABASE_URL=postgresql://tapwin:strongpassword@localhost:5432/tapwin
JWT_SECRET=<64-char-random-string-use-openssl-rand-base64-48>
RAZORPAY_KEY_ID=rzp_live_xxxxxxxxxxxx
RAZORPAY_KEY_SECRET=your_live_secret
```

Generate strong JWT secret:
```bash
openssl rand -base64 48
```

### Step 8: Performance Tuning for 1000+ Users

**PostgreSQL** (`/etc/postgresql/14/main/postgresql.conf`):
```conf
max_connections = 200
shared_buffers = 256MB
effective_cache_size = 768MB
work_mem = 4MB
maintenance_work_mem = 64MB
```

**PM2 Cluster Mode** (already configured with `-i max`):
Uses all CPU cores for Node.js clustering.

**Nginx Worker Processes**:
```nginx
worker_processes auto;
worker_connections 2048;
```

---

## 🧪 Testing

### Manual Test Flow
1. Register with phone number (OTP shown in server console in dev mode)
2. Add ₹50+ to wallet via test Razorpay (use card 4111111111111111)
3. Admin: Create a game → Start it
4. User: Join game → Complete quiz
5. Admin: End game → Prizes distributed
6. Check wallet for winnings

### Razorpay Test Cards
| Card | CVV | Expiry |
|------|-----|--------|
| 4111 1111 1111 1111 | Any 3 digits | Any future date |
| 5267 3181 8797 5449 (Mastercard) | Any | Any future |

---

## 📊 Scaling Architecture (Production)

```
Users
  ↓
CloudFront CDN (static assets)
  ↓
Load Balancer (AWS ALB)
  ├── EC2 Instance 1 (Next.js)
  ├── EC2 Instance 2 (Next.js)
  │
  └── API Gateway
      ├── EC2 Instance 1 (Express + Socket.io)
      └── EC2 Instance 2 (Express + Socket.io)
           ↓
      Redis (Socket.io adapter for multi-instance)
           ↓
      RDS PostgreSQL (Multi-AZ)
```

For multi-instance Socket.io, add:
```bash
npm install @socket.io/redis-adapter ioredis
```

---

## 📞 Support & Integrations

### SMS OTP Provider (Production)
Replace the mock `sendOTP` function in `routes/auth.js` with:
- **MSG91**: Popular in India, good rates
- **Twilio**: International, reliable
- **TextLocal**: Cost-effective for India

### KYC (for ₹10,000+ withdrawals)
Integrate Digio or KARZA for Aadhaar/PAN verification.

---

## ⚠️ Legal Disclaimer

This platform is intended for skill-based gaming. Operators must ensure compliance with:
- IT Act 2000
- FEMA regulations for payment processing
- State-specific gaming laws
- GST compliance for platform fees
- TDS deduction on winnings above ₹10,000

Consult a legal advisor before going live in production.

---

*Built with ❤️ for the Indian gaming market. Fast, secure, addictive.*

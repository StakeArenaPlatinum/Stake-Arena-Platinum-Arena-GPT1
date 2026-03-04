const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const PORT = process.env.PORT || 3000;
const HASH_TO_USD = 100000; // private conversion reference

const state = {
  users: {
    demo: {
      id: 'demo',
      name: 'Demo Miner',
      hashPower: 12,
      sapBalance: 0,
      stakingRatio: 0.5,
      earningsUsd: 0,
      payoutAddress: 'cw_demo_wallet',
      lastTick: Date.now(),
      adsWatched: 0
    }
  },
  adProviders: [
    { id: 'adnet_alpha', name: 'AdNet Alpha', rewardHash: 2, active: true },
    { id: 'reward_stream', name: 'RewardStream', rewardHash: 3, active: true }
  ],
  payoutProviders: [
    { id: 'ccpayments', name: 'CCPayments (CWallet)', feeRatio: 0.03, active: true }
  ],
  payoutRequests: [],
  adminConfig: {
    earningRatio: 15,
    stakingBoost: 1.25,
    treasuryMultiplier: 1.1
  }
};

function sendJson(res, code, payload) {
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(payload));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1_000_000) {
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function getUser(userId) {
  return state.users[userId] || state.users.demo;
}

function computeTick(user) {
  const now = Date.now();
  const secondsElapsed = Math.floor((now - user.lastTick) / 1000);
  if (secondsElapsed <= 0) return;

  const perSecondUsd = (user.hashPower * user.stakingRatio * state.adminConfig.earningRatio * state.adminConfig.stakingBoost * state.adminConfig.treasuryMultiplier) / HASH_TO_USD;

  user.earningsUsd += perSecondUsd * secondsElapsed;
  user.sapBalance += user.hashPower * 0.1 * secondsElapsed;
  user.lastTick = now;
}

function serializeUser(user) {
  computeTick(user);
  return {
    id: user.id,
    name: user.name,
    hashPower: user.hashPower,
    sapBalance: Number(user.sapBalance.toFixed(4)),
    stakingRatio: user.stakingRatio,
    earningsUsd: Number(user.earningsUsd.toFixed(6)),
    payoutAddress: user.payoutAddress,
    adsWatched: user.adsWatched,
    minerStatus: 'ACTIVE',
    hiddenHashConversion: 'private'
  };
}

function serveStatic(req, res, pathname) {
  const safePath = pathname === '/' ? '/index.html' : pathname;
  const filePath = path.join(__dirname, 'public', safePath);
  if (!filePath.startsWith(path.join(__dirname, 'public'))) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }

    const ext = path.extname(filePath);
    const typeMap = {
      '.html': 'text/html',
      '.css': 'text/css',
      '.js': 'application/javascript',
      '.json': 'application/json'
    };
    res.writeHead(200, { 'Content-Type': typeMap[ext] || 'application/octet-stream' });
    res.end(data);
  });
}

async function handleApi(req, res, urlObj) {
  const userId = urlObj.searchParams.get('userId') || 'demo';
  const user = getUser(userId);

  if (req.method === 'GET' && urlObj.pathname === '/api/dashboard') {
    return sendJson(res, 200, {
      user: serializeUser(user),
      adProviders: state.adProviders,
      payoutProviders: state.payoutProviders,
      payoutRequests: state.payoutRequests,
      adminConfig: state.adminConfig
    });
  }

  if (req.method === 'POST' && urlObj.pathname === '/api/watch-ad') {
    const body = await readBody(req);
    const provider = state.adProviders.find((item) => item.id === body.providerId && item.active);
    if (!provider) return sendJson(res, 400, { error: 'Provider unavailable' });

    user.hashPower += provider.rewardHash;
    user.adsWatched += 1;
    computeTick(user);

    return sendJson(res, 200, { message: 'Ad watched successfully', user: serializeUser(user) });
  }

  if (req.method === 'POST' && urlObj.pathname === '/api/request-payout') {
    const body = await readBody(req);
    computeTick(user);
    const amount = Number(body.amountUsd);
    const provider = state.payoutProviders.find((p) => p.id === body.providerId && p.active);

    if (!provider) return sendJson(res, 400, { error: 'Provider unavailable' });
    if (!Number.isFinite(amount) || amount <= 0) return sendJson(res, 400, { error: 'Amount must be positive' });
    if (amount > user.earningsUsd) return sendJson(res, 400, { error: 'Insufficient balance' });

    user.earningsUsd -= amount;
    const fee = amount * provider.feeRatio;
    const netAmount = amount - fee;

    const request = {
      id: `pay_${Date.now()}`,
      userId: user.id,
      providerId: provider.id,
      grossAmount: Number(amount.toFixed(6)),
      fee: Number(fee.toFixed(6)),
      netAmount: Number(netAmount.toFixed(6)),
      status: 'PENDING',
      createdAt: new Date().toISOString()
    };

    state.payoutRequests.unshift(request);
    return sendJson(res, 201, { request, user: serializeUser(user) });
  }

  if (req.method === 'POST' && urlObj.pathname === '/api/admin/config') {
    const body = await readBody(req);
    state.adminConfig = {
      ...state.adminConfig,
      ...Object.fromEntries(Object.entries(body).filter(([, v]) => Number.isFinite(v) && v > 0))
    };
    return sendJson(res, 200, { adminConfig: state.adminConfig });
  }

  if (req.method === 'POST' && urlObj.pathname === '/api/admin/ad-providers') {
    const body = await readBody(req);
    const entry = {
      id: body.id || `ad_${Date.now()}`,
      name: body.name || 'Unnamed provider',
      rewardHash: Number(body.rewardHash) || 1,
      active: body.active !== false
    };
    state.adProviders.push(entry);
    return sendJson(res, 201, { adProviders: state.adProviders });
  }

  if (req.method === 'DELETE' && urlObj.pathname.startsWith('/api/admin/ad-providers/')) {
    const id = urlObj.pathname.split('/').pop();
    state.adProviders = state.adProviders.filter((item) => item.id !== id);
    return sendJson(res, 200, { adProviders: state.adProviders });
  }

  if (req.method === 'POST' && urlObj.pathname === '/api/admin/payout-providers') {
    const body = await readBody(req);
    const entry = {
      id: body.id || `payout_${Date.now()}`,
      name: body.name || 'Unnamed payout provider',
      feeRatio: Number(body.feeRatio) || 0.01,
      active: body.active !== false
    };
    state.payoutProviders.push(entry);
    return sendJson(res, 201, { payoutProviders: state.payoutProviders });
  }

  if (req.method === 'DELETE' && urlObj.pathname.startsWith('/api/admin/payout-providers/')) {
    const id = urlObj.pathname.split('/').pop();
    state.payoutProviders = state.payoutProviders.filter((item) => item.id !== id);
    return sendJson(res, 200, { payoutProviders: state.payoutProviders });
  }

  if (req.method === 'POST' && urlObj.pathname.startsWith('/api/admin/payouts/')) {
    const payoutId = urlObj.pathname.split('/').pop();
    const body = await readBody(req);
    const request = state.payoutRequests.find((item) => item.id === payoutId);
    if (!request) return sendJson(res, 404, { error: 'Payout request not found' });

    request.status = body.status === 'APPROVED' ? 'APPROVED' : 'REJECTED';
    request.updatedAt = new Date().toISOString();
    return sendJson(res, 200, { payoutRequests: state.payoutRequests });
  }

  return sendJson(res, 404, { error: 'Not found' });
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (urlObj.pathname.startsWith('/api/')) {
      await handleApi(req, res, urlObj);
      return;
    }
    serveStatic(req, res, urlObj.pathname);
  } catch (err) {
    sendJson(res, 500, { error: err.message || 'Server error' });
  }
});

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`Stake Arena server running on http://localhost:${PORT}`);
  });
}

module.exports = { server, state, computeTick, HASH_TO_USD };

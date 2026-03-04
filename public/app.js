const userId = 'demo';

async function api(path, options = {}) {
  const res = await fetch(`${path}${path.includes('?') ? '&' : '?'}userId=${userId}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options
  });
  return res.json();
}

function setOptions(id, items, labelField = 'name') {
  const select = document.getElementById(id);
  select.innerHTML = '';
  items.filter((x) => x.active !== false).forEach((item) => {
    const option = document.createElement('option');
    option.value = item.id;
    option.textContent = item[labelField];
    select.appendChild(option);
  });
}

function renderStats(user) {
  const stats = document.getElementById('stats');
  stats.innerHTML = '';
  const rows = [
    ['Miner', user.minerStatus],
    ['Hash Power', user.hashPower],
    ['SAP Balance', user.sapBalance],
    ['Earnings (USD)', user.earningsUsd],
    ['Ads Watched', user.adsWatched],
    ['Staking Ratio', user.stakingRatio]
  ];

  for (const [label, value] of rows) {
    const el = document.createElement('div');
    el.className = 'stat';
    el.innerHTML = `<strong>${label}</strong><br/>${value}`;
    stats.appendChild(el);
  }
}

function renderProviderList(listId, providers, onRemove) {
  const list = document.getElementById(listId);
  list.innerHTML = '';
  providers.forEach((provider) => {
    const li = document.createElement('li');
    li.innerHTML = `${provider.name} <button data-id="${provider.id}">Remove</button>`;
    li.querySelector('button').addEventListener('click', () => onRemove(provider.id));
    list.appendChild(li);
  });
}

function renderPayoutRequests(requests) {
  const list = document.getElementById('payoutRequests');
  list.innerHTML = '';
  requests.forEach((req) => {
    const li = document.createElement('li');
    li.innerHTML = `${req.id} | ${req.userId} | $${req.netAmount} | ${req.status}
      <button data-status="APPROVED">Approve</button>
      <button data-status="REJECTED">Reject</button>`;

    li.querySelectorAll('button').forEach((button) => {
      button.addEventListener('click', async () => {
        await api(`/api/admin/payouts/${req.id}`, {
          method: 'POST',
          body: JSON.stringify({ status: button.dataset.status })
        });
        await refresh();
      });
    });

    list.appendChild(li);
  });
}

async function refresh() {
  const data = await api('/api/dashboard');
  renderStats(data.user);
  setOptions('adProvider', data.adProviders);
  setOptions('payoutProvider', data.payoutProviders);
  renderProviderList('adProviderList', data.adProviders, async (id) => {
    await api(`/api/admin/ad-providers/${id}`, { method: 'DELETE' });
    await refresh();
  });
  renderProviderList('payoutProviderList', data.payoutProviders, async (id) => {
    await api(`/api/admin/payout-providers/${id}`, { method: 'DELETE' });
    await refresh();
  });
  renderPayoutRequests(data.payoutRequests);

  document.getElementById('earningRatio').value = data.adminConfig.earningRatio;
  document.getElementById('stakingBoost').value = data.adminConfig.stakingBoost;
  document.getElementById('treasuryMultiplier').value = data.adminConfig.treasuryMultiplier;
}

document.getElementById('watchAdBtn').addEventListener('click', async () => {
  await api('/api/watch-ad', {
    method: 'POST',
    body: JSON.stringify({ providerId: document.getElementById('adProvider').value })
  });
  await refresh();
});

document.getElementById('requestPayoutBtn').addEventListener('click', async () => {
  const res = await api('/api/request-payout', {
    method: 'POST',
    body: JSON.stringify({
      providerId: document.getElementById('payoutProvider').value,
      amountUsd: Number(document.getElementById('payoutAmount').value)
    })
  });
  document.getElementById('payoutResponse').textContent = res.error || `Payout ${res.request?.id} requested`;
  await refresh();
});

document.getElementById('saveConfigBtn').addEventListener('click', async () => {
  await api('/api/admin/config', {
    method: 'POST',
    body: JSON.stringify({
      earningRatio: Number(document.getElementById('earningRatio').value),
      stakingBoost: Number(document.getElementById('stakingBoost').value),
      treasuryMultiplier: Number(document.getElementById('treasuryMultiplier').value)
    })
  });
  await refresh();
});

document.getElementById('addAdProviderBtn').addEventListener('click', async () => {
  await api('/api/admin/ad-providers', {
    method: 'POST',
    body: JSON.stringify({
      name: document.getElementById('newAdProviderName').value,
      rewardHash: Number(document.getElementById('newAdProviderReward').value)
    })
  });
  await refresh();
});

document.getElementById('addPayoutProviderBtn').addEventListener('click', async () => {
  await api('/api/admin/payout-providers', {
    method: 'POST',
    body: JSON.stringify({
      name: document.getElementById('newPayoutProviderName').value,
      feeRatio: Number(document.getElementById('newPayoutProviderFee').value)
    })
  });
  await refresh();
});

refresh();
setInterval(refresh, 1000);

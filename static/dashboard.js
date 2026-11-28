document.addEventListener('DOMContentLoaded', async () => {
  const user = await checkAuth(true);
  if (!user) return;

  document.getElementById('navAuth').innerHTML = `
    ${user.is_admin ? '<a href="/static/admin.html" class="gold">Admin</a>' : ''}
    <div class="nav-user">
      <span class="name">${user.name}</span>
      <img class="avatar" src="${user.avatar_url || 'https://ui-avatars.com/api/?name=' + user.name + '&background=191919&color=fff'}" alt="">
      <a href="/auth/logout" class="btn btn-secondary btn-sm">Logout</a>
    </div>
  `;

  document.getElementById('welcomeMsg').textContent = `Your Keys, ${user.name}`;

  loadKeys();

  // Keep each key's countdown ticking every second, and re-pull from the
  // server once in a while so a key that just expired actually drops off
  // the list (the server soft-revokes it on the next /api/my-keys call).
  setInterval(tickKeyExpiries, 1000);
  setInterval(loadKeys, 30000);

  document.getElementById('dashRedeem').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = document.getElementById('dashKey');
    const key = input.value.trim();
    if (!key) return;
    const btn = document.getElementById('dashRedeemBtn');
    btn.disabled = true;
    btn.textContent = 'Redeeming...';
    const res = await api('POST', '/api/redeem', { key });
    if (res.success) {
      showToast('Key redeemed', 'success');
      input.value = '';
      loadKeys();
    } else {
      showToast(res.error || 'Failed to redeem key', 'error');
    }
    btn.disabled = false;
    btn.textContent = 'Redeem key';
  });
});

async function loadKeys() {
  const keysGrid = document.getElementById('keysGrid');
  const emptyState = document.getElementById('emptyState');
  
  const response = await fetch('/api/my-keys');
  if (!response.ok) return;
  const keys = await response.json();

  const kc = document.getElementById('keyCount'), lc = document.getElementById('liveCount');
  if (kc) kc.textContent = keys.length;
  if (lc) lc.textContent = keys.filter(k => k.cookie_valid).length;
  
  if (keys.length === 0) {
    emptyState.classList.remove('hidden');
    keysGrid.classList.add('hidden');
    return;
  }
  
  emptyState.classList.add('hidden');
  keysGrid.classList.remove('hidden');
  
  const PAL = [['#e50914','#14060a','#ff7a45'],['#2c3f9a','#080a18','#7fa2ff'],['#b8861b','#17110a','#ffd36b'],['#a1157a','#10061a','#ff4fd0']];
  keysGrid.innerHTML = keys.map(k => { const p = PAL[k.id % PAL.length]; return `
    <div class="key-card" id="key-card-${k.id}">
      <div class="key-art art${k.id % 6}" style="--a:${p[0]};--b:${p[1]};--c:${p[2]}">
        <span class="key-art-t">Netflix Premium</span>
        <div class="badge ${k.cookie_valid ? 'badge-success' : 'badge-error'}">
          <div class="dot ${k.cookie_valid ? 'green' : 'red'}"></div>
          ${k.cookie_valid ? 'Live' : 'Checking'}
        </div>
      </div>
      <div class="key-card-top">
        <button class="key-code" onclick="toggleKey(${k.id}, '${k.key_code}')" id="key-display-${k.id}" title="Click to reveal">${maskKey(k.key_code)}</button>
      </div>
      <div class="key-card-meta">
        <div>Redeemed <b>${new Date(k.redeemed_at).toLocaleDateString()}</b></div>
        <div style="margin-top:0.5rem">${expiryPillHtml(k)}</div>
      </div>

      <div class="key-card-body">
        <button class="btn btn-primary btn-block" onclick="generateLink(${k.id}, this)">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
          Genera link Netflix
        </button>
        <div id="link-container-${k.id}" class="hidden link-box"></div>
      </div>
    </div>
  `; }).join('');
}

// ── Expiry countdown ─────────────────────────────────────────────────────────

function formatRemaining(seconds) {
  if (seconds <= 0) return 'Scaduta';
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (d > 0) return `${d}g ${h}h rimanenti`;
  if (h > 0) return `${h}h ${m}m rimanenti`;
  if (m > 0) return `${m}m ${s}s rimanenti`;
  return `${s}s rimanenti`;
}

function expiryPillHtml(k) {
  if (k.is_lifetime) {
    return `<span class="expiry-pill life">
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
      Accesso a vita
    </span>`;
  }
  const secs = k.seconds_remaining ?? 0;
  const cls = secs <= 0 ? 'gone' : (secs < 3600 ? 'soon' : 'ok');
  return `<span class="expiry-pill ${cls}" data-expires-at="${k.expires_at}">${formatRemaining(secs)}</span>`;
}

function tickKeyExpiries() {
  document.querySelectorAll('.expiry-pill[data-expires-at]').forEach(el => {
    const expiresAt = new Date(el.dataset.expiresAt).getTime();
    const secs = Math.round((expiresAt - Date.now()) / 1000);
    el.textContent = formatRemaining(secs);
    el.classList.remove('ok', 'soon', 'gone');
    el.classList.add(secs <= 0 ? 'gone' : (secs < 3600 ? 'soon' : 'ok'));
    if (secs <= 0) {
      // Pull a fresh list shortly after a key hits zero so it actually
      // disappears once the server has soft-revoked it.
      setTimeout(loadKeys, 1500);
    }
  });
}

function maskKey(key) {
  if(!key || key.length < 15) return 'KAIRO-****-****-****';
  const parts = key.split('-');
  return `${parts[0]}-****-****-${parts[3]}`;
}

window.toggleKey = function(id, fullKey) {
  const display = document.getElementById(`key-display-${id}`);
  if (display.innerText.includes('****')) {
    display.innerText = fullKey;
  } else {
    display.innerText = maskKey(fullKey);
  }
}

window.generateLink = async function(id, btnElem) {
  const originalHtml = btnElem ? btnElem.innerHTML : '';
  if (btnElem) {
    btnElem.disabled = true;
    btnElem.textContent = 'Generando link...';
  }
  
  const linkContainer = document.getElementById(`link-container-${id}`);
  linkContainer.classList.add('hidden');
  
  try {
    const res = await api('POST', '/api/generate-link', { key_id: id });
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    
    const url = res.url;
    if (!url) {
      showToast('Errore generazione link', 'error');
      return;
    }
    
    linkContainer.innerHTML = `
      <div class="link-box-head"><span>Link Netflix (universale)</span><span>Live token</span></div>
      <div class="link-url">${url}</div>
      <div class="link-actions">
        <button class="btn btn-primary btn-sm" onclick="copyToClipboard('${url}')">Copia link</button>
        <button class="btn btn-secondary btn-sm" onclick="openNetflixLink('${url}')">Apri subito</button>
      </div>
    `;
    linkContainer.classList.remove('hidden');
    showToast('Nuovo link generato!', 'success');
  } catch (err) {
    console.error(err);
    showToast('Errore di connessione', 'error');
  } finally {
    if (btnElem) {
      btnElem.disabled = false;
      btnElem.innerHTML = originalHtml;
    }
  }
}

window.openNetflixLink = function(url) {
  // Triggers native iOS/Android App Universal Link without opening blank web tab
  window.location.href = url;
};



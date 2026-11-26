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
  
  if (keys.length === 0) {
    emptyState.classList.remove('hidden');
    keysGrid.classList.add('hidden');
    return;
  }
  
  emptyState.classList.add('hidden');
  keysGrid.classList.remove('hidden');
  
  keysGrid.innerHTML = keys.map(k => `
    <div class="key-card" id="key-card-${k.id}">
      <div class="key-card-top">
        <button class="key-code" onclick="toggleKey(${k.id}, '${k.key_code}')" id="key-display-${k.id}" title="Click to reveal">${maskKey(k.key_code)}</button>
        <div class="badge ${k.cookie_valid ? 'badge-success' : 'badge-error'}">
          <div class="dot ${k.cookie_valid ? 'green' : 'red'}"></div>
          ${k.cookie_valid ? 'Live' : 'Checking'}
        </div>
      </div>
      <div class="key-card-meta">Redeemed <b>${new Date(k.redeemed_at).toLocaleDateString()}</b></div>

      <div class="key-card-body">
        <button class="btn btn-primary btn-block" onclick="generateLink(${k.id}, this)">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
          Genera link Netflix
        </button>
        <div id="link-container-${k.id}" class="hidden link-box"></div>
      </div>
    </div>
  `).join('');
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



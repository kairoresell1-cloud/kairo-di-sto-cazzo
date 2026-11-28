document.addEventListener('DOMContentLoaded', async () => {
  const user = await requireAdmin();
  if (!user) return;

  loadStats();
  loadKeysTable();
  setupDurationPicker('genDuration', 'genAmountWrap', 'genAmountLabel');
  setupDurationPicker('modDuration', 'modAmountWrap', 'modAmountLabel');

  // Keep expiry countdowns in the table fresh, and quietly drop keys that
  // expired while the page was open (they disappear once the server sweep
  // revokes them on the next fetch).
  setInterval(() => { tickExpiryPills(); }, 1000);
  setInterval(() => { loadKeysTable(document.getElementById('searchKeys').value); loadStats(); }, 30000);

  if (user.is_owner) {
    document.getElementById('nav-tab-admins').classList.remove('hidden');
    loadUsersTable();
  }

  // Tabs setup
  document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
      
      tab.classList.add('active');
      document.getElementById(`tab-${tab.dataset.target}`).classList.add('active');
    });
  });

  // Search setup
  document.getElementById('searchKeys').addEventListener('input', (e) => {
    loadKeysTable(e.target.value);
  });

  // Drag and Drop (document level)
  const dropZone = document.getElementById('dropZone');
  document.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.classList.add('dragover');
  });
  document.addEventListener('dragleave', () => {
    dropZone.classList.remove('dragover');
  });
  document.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('dragover');
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleDroppedFiles(e.dataTransfer.files);
    }
  });
});

async function loadStats() {
  try {
    const res = await fetch('/api/admin/stats');
    if (!res.ok) return;
    const stats = await res.json();
    
    document.getElementById('stat-total-keys').textContent = stats.total_keys;
    document.getElementById('stat-available-keys').textContent = stats.available_keys;
    document.getElementById('stat-redeemed-keys').textContent = stats.redeemed_keys;
    document.getElementById('stat-valid-cookies').innerHTML = `${stats.valid_cookies} <small>(<b>${stats.free_valid_cookies}</b> liberi)</small>`;
  } catch (e) {
    console.error('Failed to load stats', e);
  }
}

let _allKeysCache = [];

async function loadKeysTable(search = '') {
  try {
    const res = await fetch('/api/admin/keys');
    if (!res.ok) return;
    const data = await res.json();
    let keys = data.keys || [];
    _allKeysCache = keys;

    if (search) {
      const s = search.toLowerCase();
      keys = keys.filter(k => k.key_code.toLowerCase().includes(s) || (k.user_email && k.user_email.toLowerCase().includes(s)));
    }

    const tbody = document.getElementById('keysTableBody');
    tbody.innerHTML = keys.map(k => {
      let statusBadge = `<span class="badge badge-success">Available</span>`;
      if (k.is_revoked) statusBadge = `<span class="badge badge-error">Revoked</span>`;
      else if (k.redeemed_at) statusBadge = `<span class="badge badge-blue">Redeemed</span>`;

      let cookieBadge = '-';
      if (k.redeemed_at) {
        cookieBadge = `<div class="badge ${k.cookie_valid ? 'badge-success' : 'badge-error'}">
          <div class="dot ${k.cookie_valid ? 'green' : 'red'}"></div>
          ${k.cookie_valid ? 'Valid' : 'Invalid'}
        </div>`;
      }

      return `
        <tr>
          <td class="mono">${k.key_code}</td>
          <td>${statusBadge}</td>
          <td>${expiryPillHtml(k)}</td>
          <td>${k.user_email || '-'}</td>
          <td>${cookieBadge}</td>
          <td>
            <div style="display:flex;gap:6px">
              ${!k.is_revoked ? `<button class="btn btn-secondary btn-sm" onclick="openExpiryModal(${k.id})">Duration</button>` : ''}
              <button class="btn btn-danger btn-sm" onclick="revokeKey(${k.id})">Delete</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  } catch (e) {
    console.error('Failed to load keys', e);
  }
}

// ── Expiry countdown rendering ──────────────────────────────────────────────

function formatRemaining(seconds) {
  if (seconds <= 0) return 'Expired';
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (d > 0) return `${d}g ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

function expiryPillHtml(k) {
  if (k.is_revoked && !k.is_lifetime && k.expires_at) {
    return `<span class="expiry-pill gone">Expired</span>`;
  }
  if (k.is_lifetime) {
    return `<span class="expiry-pill life">Lifetime</span>`;
  }
  const secs = k.seconds_remaining ?? 0;
  const cls = secs <= 0 ? 'gone' : (secs < 3600 ? 'soon' : 'ok');
  return `<span class="expiry-pill ${cls}" data-expires-at="${k.expires_at}">${formatRemaining(secs)}</span>`;
}

function tickExpiryPills() {
  document.querySelectorAll('.expiry-pill[data-expires-at]').forEach(el => {
    const expiresAt = new Date(el.dataset.expiresAt).getTime();
    const secs = Math.round((expiresAt - Date.now()) / 1000);
    el.textContent = formatRemaining(secs);
    el.classList.remove('ok', 'soon', 'gone');
    el.classList.add(secs <= 0 ? 'gone' : (secs < 3600 ? 'soon' : 'ok'));
  });
}

// ── Duration picker (shared by the generate form and the duration modal) ──

function setupDurationPicker(groupId, amountWrapId, amountLabelId) {
  const seg = document.getElementById(groupId).querySelector('.duration-seg');
  const amountWrap = document.getElementById(amountWrapId);
  const amountLabel = document.getElementById(amountLabelId);

  seg.querySelectorAll('button').forEach(btn => {
    btn.addEventListener('click', () => {
      seg.querySelectorAll('button').forEach(b => b.classList.remove('on'));
      btn.classList.add('on');
      const unit = btn.dataset.unit;
      if (unit === 'lifetime') {
        amountWrap.classList.add('hidden-amount');
      } else {
        amountWrap.classList.remove('hidden-amount');
        if (amountLabel) amountLabel.textContent = unit;
      }
    });
  });
}

function getDurationPickerValue(groupId, amountInputId) {
  const seg = document.getElementById(groupId).querySelector('.duration-seg');
  const active = seg.querySelector('button.on');
  const unit = active ? active.dataset.unit : 'hours';
  const amountInput = document.getElementById(amountInputId);
  const amount = amountInput ? parseInt(amountInput.value, 10) || 1 : 1;
  return { unit, amount };
}

// ── Duration management modal ───────────────────────────────────────────────

let _expiryModalKeyId = null;

window.openExpiryModal = function(keyId) {
  const key = _allKeysCache.find(k => k.id === keyId);
  if (!key) return;
  _expiryModalKeyId = keyId;

  document.getElementById('expiryModalKey').textContent = key.key_code;
  document.getElementById('expiryModalCurrent').outerHTML = expiryPillHtml(key).replace('class="expiry-pill', 'id="expiryModalCurrent" class="expiry-pill');

  document.getElementById('expiryModal').classList.remove('hidden');
}

window.closeExpiryModal = function() {
  document.getElementById('expiryModal').classList.add('hidden');
  _expiryModalKeyId = null;
}

window.applyExpiryAction = async function(mode) {
  if (!_expiryModalKeyId) return;
  const body = { key_id: _expiryModalKeyId, mode };

  if (mode !== 'lifetime') {
    const { unit, amount } = getDurationPickerValue('modDuration', 'modAmount');
    body.unit = unit;
    body.amount = amount;
  }

  const res = await api('POST', '/api/admin/set-key-expiry', body);
  if (res.success) {
    const labels = { set: 'Durata impostata', extend: 'Tempo aggiunto', reduce: 'Tempo rimosso', lifetime: 'Impostata a vita' };
    showToast(labels[mode] || 'Aggiornato', 'success');
    closeExpiryModal();
    loadKeysTable(document.getElementById('searchKeys').value);
    loadStats();
  } else {
    showToast(res.error || 'Operazione non riuscita', 'error');
  }
}

window.revokeKeyFromModal = async function() {
  if (!_expiryModalKeyId) return;
  const id = _expiryModalKeyId;
  closeExpiryModal();
  await revokeKey(id);
}

window.generateNewKeys = async function() {
  const count = document.getElementById('genCount').value;
  const { unit, amount } = getDurationPickerValue('genDuration', 'genAmount');
  const res = await api('POST', '/api/admin/generate-keys', {
    count: parseInt(count),
    duration_unit: unit,
    duration_amount: amount,
  });

  if (res.keys) {
    showToast(`Generated ${res.keys.length} keys`, 'success');
    const resultDiv = document.getElementById('genResult');
    resultDiv.classList.remove('hidden');
    resultDiv.innerHTML = res.keys.join('<br>') + `<br><br><button class="btn btn-secondary btn-sm" onclick="copyToClipboard('${res.keys.join('\\n')}')">Copy All</button>`;
    loadStats();
    loadKeysTable();
  } else {
    showToast('Failed to generate keys', 'error');
  }
}

window.revokeKey = async function(id) {
  if(!confirm('Are you sure you want to delete this key?')) return;
  
  const res = await api('POST', '/api/admin/revoke-key', { key_id: id });
  if (res.success) {
    showToast('Key deleted', 'success');
    loadStats();
    loadKeysTable();
  } else {
    showToast('Failed to delete key', 'error');
  }
}

async function handleDroppedFiles(files) {
  const fileArray = Array.from(files).filter(f => f.name.endsWith('.txt') || f.type.includes('text') || !f.type);
  if (fileArray.length === 0) {
    showToast('No text files found', 'error');
    return;
  }
  
  showToast(`Reading ${fileArray.length} files...`, 'success');
  
  let combinedContent = document.getElementById('cookieInput').value || '';
  if (combinedContent) combinedContent += '\n\n';
  
  const promises = fileArray.map(file => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = e => resolve(e.target.result);
      reader.onerror = () => resolve('');
      reader.readAsText(file);
    });
  });
  
  const contents = await Promise.all(promises);
  combinedContent += contents.filter(c => c.trim()).join('\n\n');
  
  document.getElementById('cookieInput').value = combinedContent;
  showToast(`Loaded ${fileArray.length} files, ready to upload`, 'success');
}

window.uploadCookies = async function() {
  const content = document.getElementById('cookieInput').value.trim();
  if (!content) {
    showToast('Please provide cookie data', 'error');
    return;
  }
  
  const resultDiv = document.getElementById('cookieResult');
  resultDiv.classList.remove('hidden');
  resultDiv.innerHTML = '<span class="result-title muted">Parsing cookies...</span>';
  
  // 1. Estrae i cookie dal testo raw
  const parseRes = await api('POST', '/api/admin/parse-cookies', { cookie: content });
  if (parseRes.error) {
    showToast(parseRes.error, 'error');
    resultDiv.innerHTML = `<span class="result-stats"><span class="bad">${parseRes.error}</span></span>`;
    return;
  }
  
  const sets = parseRes.cookie_sets || [];
  if (sets.length === 0) {
    resultDiv.innerHTML = '<span class="result-stats"><span class="bad">Nessun cookie valido trovato nel testo.</span></span>';
    return;
  }
  
  // 2. Valida i cookie uno alla volta per mostrare il progresso live
  let added = 0, skipped = 0, invalid = 0;
  
  for (let i = 0; i < sets.length; i++) {
    resultDiv.innerHTML = `
      <div class="result-title muted">Scansione in corso: <b>${i + 1} / ${sets.length}</b></div>
      <div class="result-stats">
        <span class="ok">${added} Aggiunti</span>
        <span class="skip">${skipped} Duplicati</span>
        <span class="bad">${invalid} Morti</span>
      </div>
    `;
    
    const valRes = await api('POST', '/api/admin/validate-cookie', sets[i]);
    if (valRes.status === 'added') added++;
    else if (valRes.status === 'skipped') skipped++;
    else invalid++;
  }
  
  // 3. Finito
  resultDiv.innerHTML = `
    <div class="result-title done">Scansione completata</div>
    <div class="result-stats">
      <span class="ok">${added} Aggiunti</span>
      <span class="skip">${skipped} Duplicati</span>
      <span class="bad">${invalid} Morti</span>
    </div>
  `;
  document.getElementById('cookieInput').value = '';
  loadStats();
}

async function loadUsersTable() {
  try {
    const res = await fetch('/api/admin/users');
    if (!res.ok) return;
    const data = await res.json();
    
    const tbody = document.getElementById('usersTableBody');
    tbody.innerHTML = data.users.map(u => {
      let roleBadge = u.is_owner 
        ? `<span class="badge badge-gold">Owner</span>`
        : u.is_admin 
          ? `<span class="badge badge-success">Admin</span>`
          : `<span class="badge">User</span>`;
          
      let actions = '';
      if (!u.is_owner) {
        if (u.is_admin) {
          actions = `<button class="btn btn-danger btn-sm" onclick="toggleAdmin(${u.id}, false)">Revoke Admin</button>`;
        } else {
          actions = `<button class="btn btn-primary btn-sm" onclick="toggleAdmin(${u.id}, true)">Make Admin</button>`;
        }
      }
      
      return `
        <tr>
          <td>
            <div class="user-cell">
              <img src="${u.avatar_url || 'https://ui-avatars.com/api/?name=' + u.name + '&background=191919&color=fff'}" alt="">
              <span>${u.name}</span>
            </div>
          </td>
          <td>${u.email}</td>
          <td>${roleBadge}</td>
          <td>${actions}</td>
        </tr>
      `;
    }).join('');
  } catch (e) {
    console.error('Failed to load users', e);
  }
}

window.toggleAdmin = async function(userId, makeAdmin) {
  const action = makeAdmin ? 'grant admin rights to' : 'revoke admin rights from';
  if(!confirm(`Are you sure you want to ${action} this user?`)) return;
  
  const res = await api('POST', '/api/admin/set-admin', { user_id: userId, is_admin: makeAdmin });
  if (res.success) {
    showToast('Admin permissions updated', 'success');
    loadUsersTable();
  } else {
    showToast(res.error || 'Failed to update permissions', 'error');
  }
}

window.cleanCookies = async function() {
  const btn = document.getElementById('btnCleanCookies');
  if(btn) {
    btn.textContent = "Verifica in background avviata...";
    btn.disabled = true;
  }
  
  const res = await api('POST', '/api/admin/clean-cookies', {});
  if(res.success) {
    showToast(res.message, 'success');
  } else {
    showToast(res.error || 'Errore', 'error');
  }
  
  setTimeout(() => {
    if(btn) {
      btn.textContent = "Pulisci Cookie Scaduti";
      btn.disabled = false;
    }
  }, 3000);
}

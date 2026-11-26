// Shared utilities

const showToast = (message, type = 'success') => {
  const container = document.getElementById('toast-container');
  if(!container) return;
  
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  const icon = type === 'success'
    ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>'
    : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>';
  toast.innerHTML = `${icon}<span>${message}</span>`;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 4000);
};

const api = async (method, path, body = null) => {
  const options = {
    method,
    headers: { 'Content-Type': 'application/json' }
  };
  if (body) {
    options.body = JSON.stringify(body);
  }
  
  try {
    const response = await fetch(path, options);
    const contentType = response.headers.get("content-type");
    if (contentType && contentType.indexOf("application/json") !== -1) {
      return await response.json();
    }
    return { error: 'Invalid response from server' };
  } catch (error) {
    return { error: 'Network error occurred' };
  }
};

const checkAuth = async (redirectOnFail = true) => {
  try {
    const response = await fetch('/api/me');
    if (response.status === 401) {
      if (redirectOnFail) {
        window.location.href = '/auth/login';
      }
      return null;
    }
    if (response.ok) {
      const user = await response.json();
      return user;
    }
  } catch (e) {
    console.error(e);
  }
  if (redirectOnFail) {
    window.location.href = '/auth/login';
  }
  return null;
};

const requireAdmin = async () => {
  const user = await checkAuth(true);
  if (user && !user.is_admin) {
    window.location.href = '/static/dashboard.html';
    return null;
  }
  return user;
};

const copyToClipboard = async (text) => {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      showToast('Link copiato negli appunti', 'success');
      return;
    }
    // Fallback for mobile Safari/Chrome or HTTP environments
    const textArea = document.createElement("textarea");
    textArea.value = text;
    textArea.style.position = "fixed";
    textArea.style.left = "-999999px";
    textArea.style.top = "-999999px";
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    const successful = document.execCommand('copy');
    textArea.remove();
    if (successful) {
      showToast('Link copiato negli appunti', 'success');
    } else {
      showToast('Seleziona e copia il testo manualmente', 'error');
    }
  } catch (err) {
    showToast('Link copiato!', 'success');
  }
};


// Changez cette constante selon l'environnement:
// Live Server: 'http://localhost:3000'
// Meme origine derriere le load balancer: ''
const API_BASE = ['localhost', '127.0.0.1'].includes(location.hostname)
  ? 'http://localhost:3000'
  : '';

const TOKEN_KEY = 'shop.jwt';
const USER_KEY = 'shop.user';
const PENDING_ORDER_KEY = 'shop.pendingOrderKey';

const state = {
  token: localStorage.getItem(TOKEN_KEY),
  user: readStoredUser(),
  products: [],
  cart: { items: [], total: 0 },
  orders: [],
  productQuantities: {},
  retryAction: null,
  toastTimer: null
};

function readStoredUser() {
  try { return JSON.parse(localStorage.getItem(USER_KEY)); }
  catch (_) { return null; }
}

function dinar(value) {
  const amount = new Intl.NumberFormat('fr-DZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value) || 0);
  return `${amount} DA`;
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
  }[char]));
}

function showAlert(message, options = {}) {
  const alert = document.querySelector('#alert');
  document.querySelector('#alert-message').textContent = message;
  alert.dataset.tone = options.temporary ? 'warning' : 'danger';
  alert.classList.remove('hidden');
  document.querySelector('#retry-button').classList.toggle('hidden', !options.temporary);
  const badge = document.querySelector('#served-badge');
  if (options.temporary) badge.dataset.health = 'warning';
  else if (options.danger) badge.dataset.health = 'error';
}

function clearAlert() {
  document.querySelector('#alert').classList.add('hidden');
  document.querySelector('#alert').removeAttribute('data-tone');
}

function showToast(message) {
  const toast = document.querySelector('#toast');
  toast.textContent = message;
  toast.classList.add('visible');
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => toast.classList.remove('visible'), 2600);
}

function setLoading(button, loading, text) {
  if (!button) return;
  button.disabled = loading;
  if (text) button.textContent = text;
}

async function api(path, options = {}) {
  const headers = new Headers(options.headers || {});
  headers.set('Accept', 'application/json');
  if (options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (state.token) headers.set('Authorization', `Bearer ${state.token}`);

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, { ...options, headers });
  } catch (_) {
    throw new Error('NETWORK');
  }

  const servedBy = response.headers.get('X-Served-By');
  if (servedBy) {
    document.querySelector('#served-label').textContent = `Instance : ${servedBy}`;
    document.querySelector('#served-badge').dataset.health = response.ok ? 'healthy' : 'error';
  }

  let payload = {};
  try { payload = await response.json(); } catch (_) {}
  if (!response.ok) {
    if (response.status === 401 && state.token) {
      logout(true);
    }
    const error = new Error(payload.error || `Erreur HTTP ${response.status}`);
    error.status = response.status;
    error.details = payload.details;
    error.expiredSession = response.status === 401 && !state.token && Boolean(payload.error?.includes('Token') || payload.error?.includes('Utilisateur'));
    throw error;
  }
  return payload;
}

function handleError(error) {
  if (error.message === 'NETWORK') {
    showAlert('Serveur temporairement indisponible ou bascule en cours. Veuillez réessayer.', { temporary: true });
  } else if ([502, 503, 504].includes(error.status)) {
    showAlert('Serveur temporairement indisponible ou bascule en cours. Veuillez réessayer.', { temporary: true });
  } else if (error.status === 401) {
    showAlert(error.expiredSession ? 'Session expirée : veuillez vous reconnecter.' : error.message);
  } else if ([400, 409].includes(error.status)) {
    showAlert(error.details?.available !== undefined
      ? `${error.message} (${error.details.available} disponible(s)).`
      : error.message);
  } else {
    showAlert(error.message || 'Une erreur inattendue est survenue.', { danger: true });
  }
}

function saveAuth(payload) {
  state.token = payload.token;
  state.user = payload.user;
  localStorage.setItem(TOKEN_KEY, state.token);
  localStorage.setItem(USER_KEY, JSON.stringify(state.user));
  document.querySelector('#auth-section').classList.add('hidden');
  document.querySelector('#app-section').classList.remove('hidden');
  document.querySelector('#main-nav').classList.remove('hidden');
  document.querySelector('#logout-button').classList.remove('hidden');
  const userBadge = document.querySelector('#user-badge');
  userBadge.textContent = state.user.name || state.user.email;
  userBadge.classList.remove('hidden');
  clearAlert();
  refreshAll();
}

function logout(expired = false) {
  state.token = null;
  state.user = null;
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  document.querySelector('#auth-section').classList.remove('hidden');
  document.querySelector('#app-section').classList.add('hidden');
  document.querySelector('#main-nav').classList.add('hidden');
  document.querySelector('#logout-button').classList.add('hidden');
  document.querySelector('#user-badge').classList.add('hidden');
  document.querySelector('#user-badge').textContent = '';
  if (expired) showAlert('Session expirée : vous avez été déconnecté.');
}

async function login(event) {
  event.preventDefault();
  const button = event.submitter;
  setLoading(button, true, 'Connexion...');
  const data = Object.fromEntries(new FormData(event.currentTarget));
  try {
    const payload = await api('/api/auth/login', { method: 'POST', body: JSON.stringify(data) });
    saveAuth(payload);
  } catch (error) {
    document.querySelector('#login-error').textContent = error.message === 'NETWORK'
      ? 'Connexion au serveur impossible. Vérifiez votre réseau puis réessayez.'
      : error.message;
    document.querySelector('#login-error').classList.remove('hidden');
    state.retryAction = () => document.querySelector('#login-form').requestSubmit();
    handleError(error);
  }
  finally { setLoading(button, false, 'Se connecter'); }
}

async function register(event) {
  event.preventDefault();
  const button = event.submitter;
  setLoading(button, true, 'Création...');
  document.querySelector('#register-success').classList.add('hidden');
  const data = Object.fromEntries(new FormData(event.currentTarget));
  try {
    const payload = await api('/api/auth/register', { method: 'POST', body: JSON.stringify(data) });
    if (payload.requiresConfirmation) {
      document.querySelector('#register-success').textContent = payload.message;
      document.querySelector('#register-success').classList.remove('hidden');
      event.currentTarget.reset();
    } else {
      saveAuth(payload);
    }
  } catch (error) {
    document.querySelector('#register-error').textContent = error.message === 'NETWORK'
      ? 'Connexion au serveur impossible. Vérifiez votre réseau puis réessayez.'
      : error.message;
    document.querySelector('#register-error').classList.remove('hidden');
    state.retryAction = () => document.querySelector('#register-form').requestSubmit();
    handleError(error);
  }
  finally { setLoading(button, false, 'Créer mon compte'); }
}

async function loadProducts() {
  try {
    const payload = await api('/api/products');
    state.products = payload.products;
    renderProducts();
    renderStock();
    clearAlert();
  } catch (error) {
    state.retryAction = loadProducts;
    if (error.status !== 401) handleError(error);
  }
}

function renderProducts() {
  const grid = document.querySelector('#products-grid');
  const search = document.querySelector('#product-search').value.trim().toLocaleLowerCase('fr');
  const category = document.querySelector('#category-filter').value;
  const products = state.products.filter((product) => {
    const searchableText = [
      product.name,
      product.category,
      product.subcategory,
      ...(Array.isArray(product.tags) ? product.tags : [])
    ].filter(Boolean).join(' ').toLocaleLowerCase('fr');
    return searchableText.includes(search)
      && (category === 'all' || product.category === category);
  });
  document.querySelector('#product-count').textContent =
    `${products.length} produit${products.length === 1 ? '' : 's'}`;
  if (!products.length) {
    grid.innerHTML = `<div class="no-results">${state.products.length
      ? 'Aucun produit ne correspond à votre recherche.'
      : 'Aucun produit disponible pour le moment.'}</div>`;
    return;
  }
  grid.innerHTML = products.map((product) => {
    const quantity = Math.min(product.stock, 99, Math.max(1, Number(state.productQuantities[product.id]) || 1));
    state.productQuantities[product.id] = quantity;
    const stockClass = product.stock === 0 ? 'badge-danger' : product.stock <= 3 ? 'badge-warning' : 'badge-success';
    const stockLabel = product.stock === 0 ? 'Rupture de stock'
      : product.stock <= 3 ? `Stock faible (${product.stock})`
        : `En stock (${product.stock})`;
    const imageUrl = safeProductImageUrl(product.imageUrl);
    const taxonomy = [product.category, product.subcategory].filter(Boolean).map(escapeHtml).join(' · ');
    const tags = Array.isArray(product.tags)
      ? product.tags.map((tag) => `<span class="product-tag">${escapeHtml(tag)}</span>`).join('')
      : '';
    return `
    <article class="product-card card ${product.stock === 0 ? 'is-unavailable' : ''}">
      <div class="product-visual${imageUrl ? ' has-image' : ''}">
        ${imageUrl
          ? `<img class="product-image" src="${escapeHtml(imageUrl)}" alt="" loading="lazy" data-fallback-icon="${productIcon(product.name)}">`
          : `<span class="product-visual-icon" aria-hidden="true">${productIcon(product.name)}</span>`}
        <span class="badge ${stockClass} product-stock">${stockLabel}</span>
      </div>
      <div class="product-content">
        <span class="product-category">${escapeHtml(product.category)}</span>
        <h3>${escapeHtml(product.name)}</h3>
        ${taxonomy ? `<div class="product-taxonomy">${taxonomy}</div>` : ''}
        ${tags ? `<div class="product-tags">${tags}</div>` : ''}
        <p>${escapeHtml(product.description || 'Un essentiel sélectionné avec soin.')}</p>
        <div class="product-meta"><span class="price">${dinar(product.price)}</span></div>
        <div class="product-controls">
          <div class="stepper" aria-label="Quantité à ajouter">
            <button class="product-qty-minus" data-product-id="${product.id}" type="button" aria-label="Diminuer la quantité" ${product.stock <= 0 || quantity <= 1 ? 'disabled' : ''}>−</button>
            <input class="product-qty-input" data-product-id="${product.id}" type="number" min="1" max="${Math.min(product.stock, 99)}" value="${quantity}" aria-label="Quantité">
            <button class="product-qty-plus" data-product-id="${product.id}" type="button" aria-label="Augmenter la quantité" ${product.stock <= 0 || quantity >= Math.min(product.stock, 99) ? 'disabled' : ''}>+</button>
          </div>
          <button class="btn btn-primary btn-full add-cart" data-product-id="${product.id}"
            ${product.stock <= 0 ? 'disabled' : ''} type="button">
            ${product.stock <= 0 ? 'Indisponible' : '<span class="add-cart-label">Ajouter au panier</span>'}
          </button>
        </div>
      </div>
    </article>
  `}).join('');
  grid.querySelectorAll('.product-image').forEach((image) => {
    image.addEventListener('error', () => {
      const fallback = document.createElement('span');
      fallback.className = 'product-visual-icon';
      fallback.setAttribute('aria-hidden', 'true');
      fallback.textContent = image.dataset.fallbackIcon;
      image.closest('.product-visual').classList.remove('has-image');
      image.replaceWith(fallback);
    }, { once: true });
  });
  grid.querySelectorAll('.add-cart').forEach((button) => {
    button.addEventListener('click', () => addToCart(Number(button.dataset.productId), button));
  });
  grid.querySelectorAll('.product-qty-minus, .product-qty-plus').forEach((button) => {
    button.addEventListener('click', () => {
      const direction = button.classList.contains('product-qty-plus') ? 1 : -1;
      updateProductQuantity(Number(button.dataset.productId), direction);
    });
  });
  grid.querySelectorAll('.product-qty-input').forEach((input) => {
    input.addEventListener('change', () => {
      const product = state.products.find((item) => item.id === Number(input.dataset.productId));
      if (product) setProductQuantity(product.id, Number(input.value), product.stock);
    });
  });
}

function productIcon(name) {
  const icons = [
    [/clavier|souris|webcam|écran|ecran|casque/i, '⌘'],
    [/ssd|disque|usb|stockage/i, '▤']
  ];
  const match = icons.find(([pattern]) => pattern.test(name));
  return match ? match[1] : '✦';
}

function safeProductImageUrl(value) {
  const imageUrl = String(value || '').trim();
  if (!imageUrl) return '';
  try {
    const url = new URL(imageUrl, API_BASE || window.location.origin);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
  } catch (_) {
    return '';
  }
}

async function confirmAccount(token) {
  try {
    const payload = await api('/api/auth/confirm', {
      method: 'POST',
      body: JSON.stringify({ token })
    });
    history.replaceState(null, '', location.pathname);
    saveAuth(payload);
    showToast('Votre adresse e-mail est confirmée.');
  } catch (error) {
    history.replaceState(null, '', location.pathname);
    setAuthMode('register');
    showAlert(error.message || 'Impossible de confirmer le compte.');
  }
}

function setProductQuantity(productId, quantity, stock) {
  state.productQuantities[productId] = Math.min(stock, 99, Math.max(1, Number.isFinite(quantity) ? Math.floor(quantity) : 1));
  renderProducts();
}

function updateProductQuantity(productId, delta) {
  const product = state.products.find((item) => item.id === productId);
  if (!product) return;
  const current = Number(state.productQuantities[productId]) || 1;
  setProductQuantity(productId, current + delta, product.stock);
}

async function loadCart() {
  try {
    const payload = await api('/api/cart');
    state.cart = payload;
    renderCart();
  } catch (error) {
    state.retryAction = loadCart;
    if (error.status !== 401) handleError(error);
  }
}

async function addToCart(productId, button) {
  const existing = state.cart.items.find((item) => item.productId === productId);
  const quantity = (existing?.quantity || 0) + (Number(state.productQuantities[productId]) || 1);
  setLoading(button, true);
  try {
    const payload = await api('/api/cart/items', {
      method: 'PUT',
      body: JSON.stringify({ productId, quantity })
    });
    state.cart = payload;
    renderCart();
    clearAlert();
    const product = state.products.find((item) => item.id === productId);
    showToast(`${product?.name || 'Produit'} ajouté au panier`);
  } catch (error) {
    state.retryAction = () => addToCart(productId, button);
    handleError(error);
  }
  finally { setLoading(button, false); }
}

function renderCart() {
  const itemCount = state.cart.items.reduce((sum, item) => sum + item.quantity, 0);
  document.querySelector('#cart-count').textContent = itemCount;
  document.querySelector('#summary-count').textContent = `${itemCount} article${itemCount === 1 ? '' : 's'}`;
  document.querySelector('#cart-total').textContent = dinar(state.cart.total);
  const container = document.querySelector('#cart-items');
  if (!state.cart.items.length) {
    container.innerHTML = `<div class="empty-state">
      <span class="empty-icon" aria-hidden="true">⌑</span>
      <h3>Votre panier est encore vide</h3>
      <p>Parcourez le catalogue et ajoutez vos produits préférés.</p>
      <button class="btn btn-primary" id="browse-catalog" type="button">Parcourir le catalogue</button>
    </div>`;
    container.querySelector('#browse-catalog').addEventListener('click', () => switchView('catalog'));
  } else {
    container.innerHTML = state.cart.items.map((item) => `
      <article class="cart-item">
        <div class="cart-product"><strong class="cart-product-name">${escapeHtml(item.name)}</strong><small>${dinar(item.price)} l’unité</small></div>
        <div class="quantity-control">
          <button class="cart-qty-minus" data-product-id="${item.productId}" type="button" aria-label="Diminuer la quantité">−</button>
          <input class="quantity" type="number" min="0" max="99" value="${item.quantity}"
            data-product-id="${item.productId}" aria-label="Quantité pour ${escapeHtml(item.name)}">
          <button class="cart-qty-plus" data-product-id="${item.productId}" type="button" aria-label="Augmenter la quantité" ${item.quantity >= 99 ? 'disabled' : ''}>+</button>
        </div>
        <strong class="line-subtotal">${dinar(item.subtotal)}</strong>
        <button class="remove-button" data-product-id="${item.productId}" type="button" title="Retirer" aria-label="Retirer ${escapeHtml(item.name)}">×</button>
      </article>
    `).join('');
  }
  container.querySelectorAll('.quantity').forEach((input) => {
    input.addEventListener('change', () => setCartQuantity(Number(input.dataset.productId), Number(input.value)));
  });
  container.querySelectorAll('.cart-qty-minus, .cart-qty-plus').forEach((button) => {
    button.addEventListener('click', () => {
      const item = state.cart.items.find((line) => line.productId === Number(button.dataset.productId));
      if (!item) return;
      const delta = button.classList.contains('cart-qty-plus') ? 1 : -1;
      setCartQuantity(item.productId, item.quantity + delta);
    });
  });
  container.querySelectorAll('.remove-button').forEach((button) => {
    button.addEventListener('click', () => removeCartItem(Number(button.dataset.productId)));
  });
  document.querySelector('#checkout-button').disabled = state.cart.items.length === 0;
  document.querySelector('#clear-cart').classList.toggle('hidden', state.cart.items.length === 0);
  const pendingKey = localStorage.getItem(PENDING_ORDER_KEY);
  document.querySelector('#idempotency-note').classList.toggle('pending', Boolean(pendingKey));
  document.querySelector('#idempotency-note').innerHTML = pendingKey
    ? `<span aria-hidden="true">◈</span> Clé de reprise : <span class="order-id">${escapeHtml(pendingKey)}</span>`
    : '<span aria-hidden="true">◈</span> Protection anti-doublon prête';
}

async function setCartQuantity(productId, quantity) {
  try {
    const payload = await api('/api/cart/items', {
      method: 'PUT',
      body: JSON.stringify({ productId, quantity })
    });
    state.cart = payload;
    renderCart();
    clearAlert();
  } catch (error) {
    state.retryAction = () => setCartQuantity(productId, quantity);
    handleError(error);
  }
}

async function removeCartItem(productId) {
  try {
    const payload = await api(`/api/cart/items/${productId}`, { method: 'DELETE' });
    state.cart = payload;
    renderCart();
  } catch (error) {
    state.retryAction = () => removeCartItem(productId);
    handleError(error);
  }
}

async function clearCart() {
  try {
    const payload = await api('/api/cart', { method: 'DELETE' });
    state.cart = payload;
    renderCart();
  } catch (error) {
    state.retryAction = clearCart;
    handleError(error);
  }
}

async function checkout() {
  const button = document.querySelector('#checkout-button');
  let key = localStorage.getItem(PENDING_ORDER_KEY);
  if (!key) {
    key = crypto.randomUUID();
    localStorage.setItem(PENDING_ORDER_KEY, key);
  }
  document.querySelector('#idempotency-note').classList.add('pending');
  document.querySelector('#idempotency-note').innerHTML =
    `<span aria-hidden="true">◈</span> Clé de reprise : <span class="order-id">${escapeHtml(key)}</span>`;
  setLoading(button, true, 'Validation en cours...');
  document.querySelector('#checkout-status').textContent = `Référence : ${key}`;
  try {
    const payload = await api('/api/orders', {
      method: 'POST',
      headers: { 'Idempotency-Key': key },
      body: JSON.stringify({ idempotencyKey: key })
    });
    localStorage.removeItem(PENDING_ORDER_KEY);
    state.cart = { items: [], total: 0 };
    renderCart();
    document.querySelector('#checkout-status').textContent = '';
    document.querySelector('#confirmation-copy').innerHTML =
      `Commande <strong class="order-id">#${escapeHtml(payload.order.id)}</strong> confirmée pour un total officiel de <strong>${dinar(payload.order.total)}</strong>${payload.duplicate ? ' (commande déjà enregistrée)' : ''}.`;
    document.querySelector('#confirmation-modal').classList.remove('hidden');
    clearAlert();
    await refreshOrders();
  } catch (error) {
    state.retryAction = checkout;
    handleError(error);
    document.querySelector('#checkout-status').textContent =
      `La clé est conservée pour le réessai : ${key}`;
  } finally {
    setLoading(button, false, 'Confirmer la commande');
  }
}

async function loadOrders() {
  try {
    const payload = await api('/api/orders');
    state.orders = payload.orders;
    renderOrders();
  } catch (error) {
    state.retryAction = loadOrders;
    if (error.status !== 401) handleError(error);
  }
}

async function refreshOrders() {
  await Promise.all([loadOrders(), loadProducts()]);
  renderStock();
}

function renderOrders() {
  const container = document.querySelector('#orders-list');
  if (!state.orders.length) {
    container.innerHTML = '<div class="empty">Aucune commande pour le moment.</div>';
    return;
  }
  container.innerHTML = state.orders.map((order) => `
    <article class="order-card">
      <div class="order-head">
        <strong class="order-id">Commande #${escapeHtml(order.id)}</strong>
        <span class="badge badge-success">${escapeHtml(order.status)}</span>
      </div>
      <div class="order-meta">${new Date(order.createdAt).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })}</div>
      <div class="summary-line"><span>Total de la commande</span><strong>${dinar(order.total)}</strong></div>
      <ul class="order-items">${order.items.map((item) => `<li><span>${escapeHtml(item.name)} × ${item.quantity}</span><strong>${dinar(item.unitPrice)} pièce</strong></li>`).join('')}</ul>
    </article>
  `).join('');
}

function renderStock() {
  document.querySelector('#stock-table').innerHTML = state.products.map((product) => {
    const stockClass = product.stock === 0 ? 'badge-danger' : product.stock <= 3 ? 'badge-warning' : 'badge-success';
    const stockText = product.stock === 0 ? 'Rupture' : product.stock <= 3 ? `Faible · ${product.stock}` : `En stock · ${product.stock}`;
    return `<tr><td>${escapeHtml(product.name)}</td><td class="stock-value"><span class="badge ${stockClass}">${stockText}</span></td></tr>`;
  }).join('');
}

async function refreshAll() {
  await Promise.all([loadProducts(), loadCart()]);
  renderCart();
  renderStock();
}

function switchView(viewName) {
  document.querySelectorAll('.main-nav .nav-link').forEach((tab) => {
    tab.classList.toggle('active', tab.dataset.view === viewName);
  });
  document.querySelectorAll('.view').forEach((view) => view.classList.add('hidden'));
  document.querySelector(`#${viewName}-view`).classList.remove('hidden');
  if (viewName === 'cart') loadCart();
  if (viewName === 'orders') refreshOrders();
}

function setAuthMode(mode) {
  const registering = mode === 'register';
  document.querySelector('#login-tab').classList.toggle('active', !registering);
  document.querySelector('#register-tab').classList.toggle('active', registering);
  document.querySelector('#login-tab').setAttribute('aria-selected', String(!registering));
  document.querySelector('#register-tab').setAttribute('aria-selected', String(registering));
  document.querySelector('#login-form').classList.toggle('hidden', registering);
  document.querySelector('#register-form').classList.toggle('hidden', !registering);
  document.querySelector('#auth-title').textContent = registering ? 'Créer votre compte.' : 'Ravi de vous revoir.';
  document.querySelector('#auth-description').textContent = registering
    ? 'Inscrivez-vous pour commencer vos achats en toute sérénité.'
    : 'Connectez-vous pour retrouver votre panier et vos commandes.';
  document.querySelector('#register-success').classList.add('hidden');
}

document.querySelector('#login-tab').addEventListener('click', () => setAuthMode('login'));
document.querySelector('#register-tab').addEventListener('click', () => setAuthMode('register'));
document.querySelector('#login-form').addEventListener('submit', login);
document.querySelector('#register-form').addEventListener('submit', register);
document.querySelector('#logout-button').addEventListener('click', () => logout(false));
document.querySelector('#refresh-products').addEventListener('click', loadProducts);
document.querySelector('#product-search').addEventListener('input', renderProducts);
document.querySelector('#category-filter').addEventListener('change', renderProducts);
document.querySelector('#clear-cart').addEventListener('click', clearCart);
document.querySelector('#checkout-button').addEventListener('click', checkout);
document.querySelector('#refresh-orders').addEventListener('click', refreshOrders);
document.querySelectorAll('.main-nav .nav-link').forEach((tab) => {
  tab.addEventListener('click', () => switchView(tab.dataset.view));
});
document.querySelector('#retry-button').addEventListener('click', async () => {
  if (!state.retryAction) return;
  const button = document.querySelector('#retry-button');
  button.disabled = true;
  try { await state.retryAction(); }
  finally { button.disabled = false; }
});
document.querySelector('#dismiss-alert').addEventListener('click', clearAlert);
document.querySelector('#confirmation-orders').addEventListener('click', () => {
  document.querySelector('#confirmation-modal').classList.add('hidden');
  switchView('orders');
});
document.querySelector('#confirmation-catalog').addEventListener('click', () => {
  document.querySelector('#confirmation-modal').classList.add('hidden');
  switchView('catalog');
});
document.querySelectorAll('#login-form input, #register-form input').forEach((input) => {
  input.addEventListener('input', () => {
    const error = input.closest('form').querySelector('.form-error');
    error.classList.add('hidden');
    error.textContent = '';
  });
});
document.querySelector('.brand[data-view]').addEventListener('click', (event) => {
  event.preventDefault();
  if (state.token) switchView('catalog');
});
document.addEventListener('keydown', (event) => {
  if (event.key === '/' && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) {
    event.preventDefault();
    document.querySelector('#product-search').focus();
  }
  if (event.key === 'Escape') document.querySelector('#confirmation-modal').classList.add('hidden');
});

const confirmationToken = new URLSearchParams(location.search).get('confirm');
if (confirmationToken) {
  confirmAccount(confirmationToken);
} else if (state.token) {
  document.querySelector('#auth-section').classList.add('hidden');
  document.querySelector('#app-section').classList.remove('hidden');
  document.querySelector('#main-nav').classList.remove('hidden');
  document.querySelector('#logout-button').classList.remove('hidden');
  document.querySelector('#user-badge').classList.remove('hidden');
  document.querySelector('#user-badge').textContent = state.user?.name || state.user?.email || 'Utilisateur';
  refreshAll();
} else {
  loadProducts();
}

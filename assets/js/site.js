/* ------------------------------------------------------------------
  site.js – site-wide behaviors (multi-page)
  ------------------------------------------------------------------ */

// Escape HTML special characters to prevent XSS when inserting user-controlled
// data into innerHTML. Use this any time server/localStorage data hits innerHTML.
function escHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Only allow http(s) image URLs from the API; anything else becomes empty.
function safeImgUrl(url) {
  try {
    const u = new URL(String(url || ''), window.location.origin);
    return (u.protocol === 'https:' || u.protocol === 'http:') ? u.href : '';
  } catch { return ''; }
}

// The session token for whoever is logged in (owner > staff > customer), or null.
function currentAuthToken() {
  return localStorage.getItem('ownerToken')
    || localStorage.getItem('staffToken')
    || localStorage.getItem('customerToken')
    || null;
}

// Role label used to key client-side caches, so a guest never sees a cached privileged payload.
function currentRole() {
  if (localStorage.getItem('isOwner') === 'true') return 'owner';
  if (localStorage.getItem('isStaff') === 'true') return 'staff';
  if (localStorage.getItem('isCustomer') === 'true') return 'customer';
  return 'guest';
}

// Global cooldown tracking for order submissions
let lastOrderTime = 0;
const ORDER_COOLDOWN_MS = 60000; // 60 seconds
// Global polling for order status updates
let statusPollingInterval = null;
// Track order statuses for notification purposes
let previousOrderStatuses = {};

// Valid routes for active-nav highlighting
const VALID_ROUTES = ['about', 'contact', 'cocktails', 'seasonal-menu', 'inventory', 'staff-orders'];
const DEFAULT_ROUTE = 'about';

// Helper: get current section ID from pathname (for active nav)
function getCurrentSectionFromPath() {
  let path = window.location.pathname;
  // Remove leading slash and trailing slash
  path = path.replace(/^\/+|\/?$/g, '');
  // Remove .html extension if present
  path = path.replace(/\.html$/, '');
  // Handle index or empty as default route
  if (!path || path === 'index' || path === '404') {
    return DEFAULT_ROUTE;
  }
  // Check if valid route
  if (VALID_ROUTES.includes(path)) {
    return path;
  }
  return DEFAULT_ROUTE;
}

document.addEventListener('DOMContentLoaded', () => {
  const navBar = document.querySelector('nav.site-nav');
  const navLinks = navBar ? navBar.querySelectorAll('a[data-section]') : [];
  const logo = document.getElementById('distLogo');
  const divider = document.getElementById('logoDivider');

  const currentSection = getCurrentSectionFromPath();
  navLinks.forEach(l => l.classList.toggle('active', l.dataset.section === currentSection));
  const showLogo = currentSection === 'cocktails';
  if (logo) logo.classList.toggle('show', showLogo);
  if (divider) divider.classList.toggle('show', showLogo);

  function updateSticky() {
    if (!navBar) return;
    const stuck = navBar.getBoundingClientRect().top <= 0;
    navBar.classList.toggle('stuck', stuck);
    const heroSmall = document.getElementById('siteHeroSmall');
    if (heroSmall) heroSmall.classList.toggle('show', stuck);
  }
  if (navBar) {
    window.addEventListener('scroll', updateSticky, { passive: true });
    window.addEventListener('resize', updateSticky);
    updateSticky();
  }
  // cache for full recipes loaded from assets/data/recipes.json
  let recipesCache = null;
  let categoriesCache = null;

  function initCocktailModals() {
    const cards    = document.querySelectorAll('.cocktail-card');
    const overlay  = document.getElementById('modalOverlay');
    if (!overlay) return; // cards may be 0 on dynamic-only pages (e.g. seasonal menu)
    let mImg       = document.getElementById('modalImg');
    const mTitle   = document.getElementById('modalTitle');
    const mIng     = document.getElementById('modalIngredients');
    const mInstr   = document.getElementById('modalInstructions');
    const closeBtn = document.getElementById('closeBtn');
    const orderBtn = document.getElementById('orderBtn');
    const modalEl = overlay.querySelector('.modal');
    const orderPanel = document.getElementById('orderPanel');
    const orderName = document.getElementById('orderName');
    const orderError = document.getElementById('orderError');
    const submitOrder = document.getElementById('submitOrder');
    const cancelOrder = document.getElementById('cancelOrder');

    // helper to load recipes.json once
    async function loadRecipes() {
      if (recipesCache) return recipesCache;
      try {
        const resp = await fetch('/assets/data/recipes.json');
        if (!resp.ok) throw new Error('Failed to load recipes.json');
        const data = await resp.json();
        // support new structure: { categories: {...}, recipes: { ... } }
        if (data && data.recipes) {
          recipesCache = data.recipes;
          categoriesCache = data.categories || {};
        } else {
          // fallback to old flat map
          recipesCache = data || {};
          categoriesCache = {};
        }
        return recipesCache;
      } catch (err) {
        console.warn('Could not load recipes.json:', err);
        recipesCache = {};
        categoriesCache = {};
        return recipesCache;
      }
    }

    // populate visible static cards with JSON data (only when cards exist on page)
    if (cards.length) loadRecipes().then(recipes => {
      cards.forEach(card => {
        const id = card.dataset.id;
        const r = id && recipes && recipes[id] ? recipes[id] : null;
        if (!r) return;
        const titleEl = card.querySelector('h3');
        if (titleEl) titleEl.textContent = r.name;
        const ingEl = card.querySelector('.ingredients');
        if (ingEl) ingEl.textContent = r.ingredients;
        const tasteEl = card.querySelector('.taste');
        if (tasteEl) tasteEl.textContent = r.taste;
        // keep dataset in sync for any code that still reads it
        card.dataset.img = r.img;
        card.dataset.name = r.name;
      });
    });

    if (cards.length) cards.forEach(card =>
      card.addEventListener('click', async () => {
        const isOwner = localStorage.getItem('isOwner') === 'true';
        const isStaff = localStorage.getItem('isStaff') === 'true';
        const isPrivileged = isOwner || isStaff;
        const isCustomer = localStorage.getItem('isCustomer') === 'true';

        // Load recipe data from recipes.json (ingredients + instructions)
        const recipes = await loadRecipes();
        const id = card.dataset.id;
        const recipe = (id && recipes && recipes[id]) ? recipes[id] : null;

        // Modal title & image come from JSON when available
        mImg.src = (recipe && recipe.img) || card.dataset.img || '';
        mTitle.textContent = (recipe && recipe.name) || card.dataset.name || '';

        // Ingredients: members see `full`, non-members see `clean` (fallback to dataset)
        const ingredientData = isPrivileged
                  ? (recipe && recipe.full) || card.dataset.clean || ''
                  : (recipe && recipe.clean) || card.dataset.clean || '';
        mIng.innerHTML = ingredientData
                            .split('\n')
                            .map(t => `<li>${escHtml(t.trim())}</li>`)
                            .join('');

        // Instructions: members see the recipe.instructions from JSON; non-members get a login prompt
        if (isPrivileged) {
          const instr = (recipe && recipe.instructions) || '';
          mInstr.innerHTML = escHtml(instr)
                                .replace(/(?:\r\n|\r|\n)/g, '<br>');
        } else {
          mInstr.innerHTML = '<p style="font-style: italic; color: #aaa;">Contact me to view detailed measurements and instructions.</p>';
        }

        // show/hide order button for customers and staff
        const orderBtn = document.getElementById('orderBtn');
        if (orderBtn) orderBtn.classList.toggle('is-hidden', !(isCustomer || isPrivileged));

        overlay.classList.add('active');
        document.body.style.overflow = 'hidden';
      })
    ); // end cards.forEach

    // Toggle image expansion on click
    // Clone the image element to reset any stacked listeners from previous page loads
    const newMImg = mImg.cloneNode(true);
    mImg.parentNode.replaceChild(newMImg, mImg);
    mImg = newMImg; // Update reference to the cloned element
    mImg.addEventListener('click', (e) => {
      e.stopPropagation();
      console.log('Image clicked, toggling expanded class');
      mImg.classList.toggle('expanded');
    }, true); // use capture phase to ensure this fires

    // Reset image size and order panel when modal closes
    const resetModal = () => {
      mImg.classList.remove('expanded');
      overlay.classList.remove('active');
      document.body.style.overflow = '';
      try {
        if (modalEl) modalEl.classList.remove('show-order');
        if (orderName) orderName.value = '';
        const orderNotes = document.getElementById('orderNotes');
        if (orderNotes) orderNotes.value = '';
        const noteCount = document.getElementById('noteCount');
        if (noteCount) noteCount.textContent = '0/120';
        if (orderError) orderError.classList.add('is-hidden');
        if (submitOrder) { submitOrder.disabled = false; submitOrder.textContent = 'Submit Order'; }
      } catch (e) { /* ignore */ }
    };

    // Order button: open order panel (slide left)
    if (orderBtn && modalEl && orderPanel) {
      orderBtn.addEventListener('click', () => {
        // prevent double-tap spam
        orderBtn.disabled = true;
        modalEl.classList.add('show-order');
        orderPanel.setAttribute('aria-hidden', 'false');
        // focus input after a tiny delay so it's visible
        setTimeout(() => {
          if (orderName) orderName.focus();
          orderBtn.disabled = false;
        }, 250);
      });
    }

    // Cancel / back from order panel
    if (cancelOrder && modalEl) {
      cancelOrder.addEventListener('click', () => {
        modalEl.classList.remove('show-order');
        if (orderName) orderName.value = '';
        if (orderError) orderError.classList.add('is-hidden');
      });
    }

    // Character counter for notes field
    const orderNotes = document.getElementById('orderNotes');
    const noteCount = document.getElementById('noteCount');
    if (orderNotes && noteCount) {
      orderNotes.addEventListener('input', () => {
        noteCount.textContent = `${orderNotes.value.length}/120`;
      });
    }
    // Submit order (with global 30s cooldown to prevent rapid repeats)
    if (submitOrder) {
      // Clone to remove any old listeners
      const newSubmitOrder = submitOrder.cloneNode(true);
      submitOrder.parentNode.replaceChild(newSubmitOrder, submitOrder);
      
      newSubmitOrder.addEventListener('click', async () => {
        // Check global cooldown (only for customers, not staff)
        const isStaff = localStorage.getItem('isStaff') === 'true';
        const now = Date.now();
        if (!isStaff && now - lastOrderTime < ORDER_COOLDOWN_MS) {
          const remaining = Math.ceil((ORDER_COOLDOWN_MS - (now - lastOrderTime)) / 1000);
          if (orderError) {
            orderError.textContent = `Please wait ${remaining}s before placing another order`;
            orderError.classList.remove('is-hidden');
          }
          return;
        }
        
        const name = (orderName && orderName.value || '').trim();
        if (!name) {
          if (orderError) {
            orderError.textContent = 'Please enter a name for the order';
            orderError.classList.remove('is-hidden');
          }
          return;
        }
        if (orderError) orderError.classList.add('is-hidden');
        
        // Disable button during submission
        newSubmitOrder.disabled = true;
        
        // Prepare order data (matching worker expectations)
        const orderNotes = document.getElementById('orderNotes');
        const orderData = {
          name,
          drink: (mTitle && mTitle.textContent) || '',
          qty: 1,
          notes: (orderNotes && orderNotes.value || '').trim()
        };
        
        try {
          // Send to Cloudflare Worker
          const orderToken = currentAuthToken();
          const resp = await fetch('https://streeter.cc/api/order', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(orderToken ? { 'X-Staff-Token': orderToken } : {})
            },
            body: JSON.stringify(orderData)
          });
          
          if (!resp.ok) {
            throw new Error(`Server error: ${resp.statusText}`);
          }
          
          const responseData = await resp.json();
          const orderId = responseData.orderId;
          
          // Success: store locally with orderId and update UI
          const existing = JSON.parse(localStorage.getItem('orders') || '[]');
          existing.push({ 
            id: orderId, 
            name, 
            recipe: orderData.drink, 
            status: 'Received',
            ts: new Date().toISOString() 
          });
          localStorage.setItem('orders', JSON.stringify(existing));
          updateCartCount();
          
          // Start polling for status updates
          startStatusPolling();
          
          if (typeof showAuthBanner === 'function') showAuthBanner(`Order placed for ${name}`);
          
          // Update global cooldown (only for customers) and close modal
          if (!isStaff) lastOrderTime = now;
          
          resetModal();
        } catch (e) {
          console.error('Order submission error:', e);
          if (orderError) {
            orderError.textContent = `Error: ${e.message}`;
            orderError.classList.remove('is-hidden');
          }
        } finally {
          newSubmitOrder.disabled = false;
        }
      });
    }

    closeBtn.onclick = resetModal;
    overlay.onclick  = e => { if (e.target === overlay) resetModal(); };
  }

  // Initialize cocktails modal behavior only if present on this page
  initCocktailModals();
  initBarCollections();
  initSeasonalMenu();

  // Request notification permission for order ready alerts
  requestNotificationPermission();

  // Register Service Worker for background notifications on mobile
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/assets/js/sw.js').then(reg => {
      console.log('Service Worker registered for notifications');
    }).catch(err => {
      console.log('Service Worker registration failed:', err);
    });
  }

});

// Helper: update cart count badge from localStorage
function updateCartCount() {
  try {
    const orders = JSON.parse(localStorage.getItem('orders') || '[]');
    const count = orders.length;
    
    // Update desktop cart count
    const cartCount = document.getElementById('cartCount');
    if (cartCount) {
      if (count === 0) {
        cartCount.classList.add('is-hidden');
      } else {
        cartCount.classList.remove('is-hidden');
        cartCount.textContent = String(count);
      }
    }
    
    // Update mobile cart count
    const mobileCartBadges = document.querySelectorAll('.nav-cart-mobile .cart-count');
    mobileCartBadges.forEach(badge => {
      if (count === 0) {
        badge.classList.add('is-hidden');
      } else {
        badge.classList.remove('is-hidden');
        badge.textContent = String(count);
      }
    });
  } catch (e) { /* ignore */ }
}

// Request permission for notifications (call once on page load)
function requestNotificationPermission() {
  if (!('Notification' in window)) {
    console.log('❌ This browser does not support Notifications API');
    return;
  }

  console.log('📱 Current notification permission:', Notification.permission);

  if (Notification.permission === 'granted') {
    console.log('✅ Notification permission already granted');
    return; // Already granted
  }

  if (Notification.permission !== 'denied') {
    Notification.requestPermission().then(permission => {
      console.log('🔔 Notification permission:', permission);
      if (permission === 'granted') {
        console.log('✅ Notification permission granted by user');
        // Send a test notification
        new Notification('🥃🍸 Notifications Enabled!', {
          body: 'You will receive alerts when your order is ready.',
          icon: '/assets/100px_StreeterDistilleryLogoW.png'
        });
      } else if (permission === 'denied') {
        console.log('❌ Notification permission denied by user');
      }
    }).catch(err => {
      console.error('❌ Error requesting notification permission:', err);
    });
  } else {
    console.log('❌ Notification permission previously denied');
  }
}

// Send notification when order is ready
function sendOrderNotification(order) {
  if (!('Notification' in window) || Notification.permission !== 'granted') {
    console.log('⚠️ Cannot send notification: API unavailable or permission not granted');
    return;
  }

  console.log('📢 Sending notification for order:', order.id);

  // Add vibration on mobile devices
  if ('vibrate' in navigator) {
    navigator.vibrate([200, 100, 200]); // Vibration pattern: 200ms, pause 100ms, 200ms
    console.log('📳 Vibration sent');
  }

  const notification = new Notification('🥃🍸 Order Ready!', {
    body: `${order.name}'s ${order.recipe} is ready for pickup!`,
    icon: '/assets/100px_StreeterDistilleryLogoW.png',
    tag: `order-${order.id}`,
    requireInteraction: true,
    badge: '/assets/100px_StreeterDistilleryLogoW.png'
  });

  console.log('✅ Notification displayed');

  // Click notification to open cart
  notification.addEventListener('click', () => {
    console.log('👆 Notification clicked');
    window.focus();
    const cartIcon = document.getElementById('navCart') || document.querySelector('.nav-cart');
    if (cartIcon) {
      cartIcon.click();
    }
  });
}

// Poll for order status updates every 10 seconds (only when orders exist)
async function pollOrderStatuses() {
  const orders = JSON.parse(localStorage.getItem('orders') || '[]');
  if (orders.length === 0) {
    stopStatusPolling();
    return;
  }

  let statusesChanged = false;
  const ordersToKeep = [];

  for (const order of orders) {
    try {
      const resp = await fetch(`https://streeter.cc/api/orders/${order.id}`);
      if (resp.ok) {
        const data = await resp.json();
        
        // Check if status changed
        if (order.status !== data.status) {
          const oldStatus = order.status;
          order.status = data.status;
          statusesChanged = true;
          
          // Send notification if order became "Ready"
          if (data.status === 'Ready' && oldStatus !== 'Ready') {
            sendOrderNotification(order);
          }
        }
        ordersToKeep.push(order);
      } else {
        // Order no longer exists on server (404 or other error), remove from cart
        console.log(`Order ${order.id} no longer exists, removing from cart`);
        statusesChanged = true;
      }
    } catch (e) {
      console.warn(`Failed to fetch status for order ${order.id}:`, e);
      // On network error, keep the order (it might be a temporary issue)
      ordersToKeep.push(order);
    }
  }

  // Only save and re-render if something actually changed
  if (statusesChanged) {
    localStorage.setItem('orders', JSON.stringify(ordersToKeep));
    updateCartCount();
    
    // Re-render cart if it's open (and show banner if status changed)
    const cartFlyoutBody = document.getElementById('cartFlyoutBody');
    const cartFlyout = document.getElementById('cartFlyout');
    if (cartFlyoutBody && cartFlyout && cartFlyout.classList.contains('show')) {
      renderCartItems();
    }
  }
}

function startStatusPolling() {
  if (statusPollingInterval) return; // Already polling
  
  statusPollingInterval = setInterval(pollOrderStatuses, 30000); // Poll every 30 seconds
  pollOrderStatuses(); // Initial poll immediately
}

function stopStatusPolling() {
  if (statusPollingInterval) {
    clearInterval(statusPollingInterval);
    statusPollingInterval = null;
  }
}

function renderCartItems() {
  const cartFlyoutBody = document.getElementById('cartFlyoutBody');
  if (!cartFlyoutBody) return;
  const orders = JSON.parse(localStorage.getItem('orders') || '[]');
  if (orders.length === 0) {
    cartFlyoutBody.innerHTML = '<p class="cart-empty">No orders yet</p>';
    stopStatusPolling();
    return;
  }
  cartFlyoutBody.innerHTML = orders.map((order, idx) => `
    <div class="cart-item">
      <div class="cart-item-info">
        <p class="recipe">${escHtml(order.recipe)}</p>
        <p class="name">For: ${escHtml(order.name)}</p>
        <p class="order-id" style="font-size: 0.8rem; opacity: 0.6; margin: 4px 0 0;">ID: ${escHtml(order.id)}</p>
        <p class="order-status" style="font-size: 0.85rem; color: #e74; margin: 4px 0 0; font-weight: 600;">${escHtml(order.status || 'Received')}</p>
      </div>
      <button class="cart-item-remove" data-order-id="${escHtml(order.id)}" type="button">Remove</button>
    </div>
  `).join('');
  // add remove button handlers
  cartFlyoutBody.querySelectorAll('.cart-item-remove').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const orderId = e.target.dataset.orderId;
      const orderToRemove = orders.find(o => o.id === orderId);
      
      // Show custom confirmation modal
      const confirmMsg = document.getElementById('confirmMessage');
      confirmMsg.textContent = `Are you sure? Removing "${orderToRemove.recipe}" from your cart will remove it from the Order Queue.`;
      
      const overlay = document.getElementById('confirmRemovalOverlay');
      overlay.classList.remove('is-hidden');
      overlay.classList.add('active');
      
      // Handle confirm button
      const confirmYesBtn = document.getElementById('confirmYesBtn');
      const confirmNoBtn = document.getElementById('confirmNoBtn');
      
      const handleConfirm = async () => {
        try {
          // Delete order from CF container - send token so worker can authorize
          console.log('Attempting to delete order:', orderId);
          const deleteToken = localStorage.getItem('customerToken') || localStorage.getItem('staffToken') || localStorage.getItem('ownerToken');
          const response = await fetch(`https://streeter.cc/api/orders/${orderId}`, {
            method: 'DELETE',
            headers: {
              'Content-Type': 'application/json',
              ...(deleteToken ? { 'X-Staff-Token': deleteToken } : {})
            }
          });
          
          console.log('Delete response status:', response.status, response.statusText);
          
          if (!response.ok) {
            const errorText = await response.text();
            console.error('Failed to delete order from server:', response.status, errorText);
            // Still delete from local cart even if server delete fails
            const filtered = orders.filter(o => o.id !== orderId);
            localStorage.setItem('orders', JSON.stringify(filtered));
            updateLoginUI();
            renderCartItems();
            closeConfirmModal();
            return;
          }
          
          const result = await response.json();
          console.log('Delete success:', result);
          
          // Remove from local cart
          const filtered = orders.filter(o => o.id !== orderId);
          localStorage.setItem('orders', JSON.stringify(filtered));
          updateLoginUI(); // refresh cart count
          renderCartItems(); // re-render
          closeConfirmModal();
        } catch (error) {
          console.error('Error deleting order:', error);
        }
      };
      
      const handleCancel = () => {
        closeConfirmModal();
      };
      
      const closeConfirmModal = () => {
        overlay.classList.add('is-hidden');
        overlay.classList.remove('active');
        confirmYesBtn.removeEventListener('click', handleConfirm);
        confirmNoBtn.removeEventListener('click', handleCancel);
      };
      
      confirmYesBtn.addEventListener('click', handleConfirm);
      confirmNoBtn.addEventListener('click', handleCancel);
      overlay.addEventListener('click', (event) => {
        if (event.target === overlay) handleCancel();
      });
    });
  });
}

    const nav      = document.querySelector('.site-nav');
    const toggle   = document.querySelector('.nav-toggle');
    const sent  = document.getElementById('nav-sentinel');

  toggle.addEventListener('click', () => {
    const isOpen = nav.classList.toggle('open');
    toggle.setAttribute('aria-expanded', isOpen);
  document.body.classList.toggle('menu-open', isOpen);
  });

  // Close menu when overlay is clicked
  nav.addEventListener('click', (e) => {
    // If clicking the overlay (the ::after pseudo-element appears as a click on nav with nothing underneath)
    if (e.target === nav && nav.classList.contains('open')) {
      nav.classList.remove('open');
      toggle.setAttribute('aria-expanded', false);
      document.body.classList.remove('menu-open');
    }
  });

  const obs = new IntersectionObserver(
    ([entry]) => nav.classList.toggle('stuck', !entry.isIntersecting),
    {
      rootMargin: `-${nav.offsetHeight}px 0px 0px 0px`
      // once the top of the page has scrolled navHeight past the viewport,
      // entry.isIntersecting becomes false ➜ we add .stuck
    }
  );
  obs.observe(sent);

  /* close drawer when any link is tapped */
document.querySelectorAll('nav.site-nav ul a')
        .forEach(a=>a.addEventListener('click', ()=>{
          nav.classList.remove('open');
          document.body.classList.remove('menu-open');
        }));

  // LOGIN / LOGOUT HANDLERS
  const loginBtn = document.getElementById('navLoginBtn');
  const logoutBtn = document.getElementById('navLogoutBtn');
  const loginForm = document.getElementById('loginForm');
  const loginOverlay = document.getElementById('loginOverlay');
  const loginCloseBtn = document.getElementById('loginCloseBtn');
  const loginError = document.getElementById('loginError');
  const loginPassword = document.getElementById('loginPassword');

  // Show login modal when clicking login button
  loginBtn.addEventListener('click', () => {
    loginOverlay.classList.add('active');
    loginPassword.focus();
  });

  // Close login modal
  loginCloseBtn.addEventListener('click', () => {
    loginOverlay.classList.remove('active');
    loginForm.reset();
    loginError.classList.add('is-hidden');
  });

  // Close on overlay click
  loginOverlay.addEventListener('click', e => {
    if (e.target === loginOverlay) {
      loginOverlay.classList.remove('active');
      loginForm.reset();
      loginError.classList.add('is-hidden');
    }
  });

  // Handle login form submission
  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const password = loginPassword.value;

    try {
      // Try owner login first
      let authResp = await fetch('https://streeter.cc/api/owner-auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password })
      });

      if (authResp.ok) {
        // Owner authentication succeeded
        loginError.classList.add('is-hidden');
        const authData = await authResp.json();
        localStorage.setItem('isOwner', 'true');
        localStorage.setItem('ownerToken', authData.token);
        updateLoginUI();
        loginOverlay.classList.remove('active');
        loginForm.reset();
        if (typeof showAuthBanner === 'function') showAuthBanner('Owner authenticated');
        // close mobile nav if it's open
        try {
          if (nav && nav.classList.contains('open')) {
            nav.classList.remove('open');
            document.body.classList.remove('menu-open');
            if (toggle && typeof toggle.setAttribute === 'function') toggle.setAttribute('aria-expanded', 'false');
          }
        } catch (e) { /* silent */ }
        return;
      }

      // Try staff login
      authResp = await fetch('https://streeter.cc/api/staff-auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password })
      });

      if (authResp.ok) {
        // Staff authentication succeeded
        loginError.classList.add('is-hidden');
        const authData = await authResp.json();
        localStorage.setItem('isStaff', 'true');
        localStorage.setItem('staffToken', authData.token);
        updateLoginUI();
        loginOverlay.classList.remove('active');
        loginForm.reset();
        if (typeof showAuthBanner === 'function') showAuthBanner('Staff authentication');
        // close mobile nav if it's open
        try {
          if (nav && nav.classList.contains('open')) {
            nav.classList.remove('open');
            document.body.classList.remove('menu-open');
            if (toggle && typeof toggle.setAttribute === 'function') toggle.setAttribute('aria-expanded', 'false');
          }
        } catch (e) { /* silent */ }
        return;
      }

      // Try customer login
      authResp = await fetch('https://streeter.cc/api/customer-auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password })
      });

      if (authResp.ok) {
        // Customer authentication succeeded
        loginError.classList.add('is-hidden');
        const authData = await authResp.json();
        localStorage.setItem('isCustomer', 'true');
        localStorage.setItem('customerToken', authData.token);
        updateLoginUI();
        loginOverlay.classList.remove('active');
        loginForm.reset();
        if (typeof showAuthBanner === 'function') showAuthBanner('Customer mode enabled');
        // close mobile nav if it's open
        try {
          if (nav && nav.classList.contains('open')) {
            nav.classList.remove('open');
            document.body.classList.remove('menu-open');
            if (toggle && typeof toggle.setAttribute === 'function') toggle.setAttribute('aria-expanded', 'false');
          }
        } catch (e) { /* silent */ }
        return;
      }

      // All authentication attempts failed
      loginError.textContent = 'Incorrect password';
      loginError.classList.remove('is-hidden');
    } catch (err) {
      console.error('Authentication error:', err);
      loginError.textContent = 'Authentication error. Please try again.';
      loginError.classList.remove('is-hidden');
    }
  });

  // Update UI based on login status (staff or customer)
  function updateLoginUI() {
    const isOwner = localStorage.getItem('isOwner') === 'true';
    const isStaff = localStorage.getItem('isStaff') === 'true';
    const isCustomer = localStorage.getItem('isCustomer') === 'true';
    const isLoggedIn = isOwner || isStaff || isCustomer;
    loginBtn.classList.toggle('is-hidden', isLoggedIn);
    logoutBtn.classList.toggle('is-hidden', !isLoggedIn);
    document.body.classList.toggle('is-owner', isOwner);
    document.body.classList.toggle('is-staff', isStaff);
    document.body.classList.toggle('is-customer', isCustomer);

    // show/hide inventory link (owner and staff only)
    const inventoryLink = document.querySelector('.nav-inventory-link');
    if (inventoryLink) inventoryLink.classList.toggle('is-hidden', !(isOwner || isStaff));

    // show/hide staff orders link (owner or staff)
    const staffOrdersLink = document.querySelector('.nav-staff-link');
    if (staffOrdersLink) staffOrdersLink.classList.toggle('is-hidden', !(isOwner || isStaff));

    // show cart for customers, staff, and owner, update count
    try {
      const cartWrap = document.getElementById('navCartWrap'); // Desktop
      const cartWrapMobile = document.getElementById('navCartWrapMobile'); // Mobile
      if (cartWrap) cartWrap.classList.toggle('is-hidden', !(isCustomer || isStaff || isOwner));
      if (cartWrapMobile) cartWrapMobile.classList.toggle('is-hidden', !(isCustomer || isStaff || isOwner));
      updateCartCount(); // use helper to update badge
    } catch (e) { /* ignore */ }
  }

  // Show a temporary auth banner message (text) — dismisses after timeout
  function showAuthBanner(text, ms = 2600) {
    const banner = document.getElementById('authBanner');
    const msg = document.getElementById('authBannerMsg');
    if (!banner || !msg) return;
    msg.textContent = text;
    banner.classList.remove('is-hidden');
    // trigger show animation
    requestAnimationFrame(() => banner.classList.add('show'));
    // hide after timeout
    clearTimeout(banner._hideTimer);
    banner._hideTimer = setTimeout(() => {
      banner.classList.remove('show');
      // after transition remove hidden to keep DOM tidy
      setTimeout(() => banner.classList.add('is-hidden'), 300);
    }, ms);
  }

  // Logout handler (clears owner, staff and customer flags)
  logoutBtn.addEventListener('click', () => {
    localStorage.removeItem('isOwner');
    localStorage.removeItem('isStaff');
    localStorage.removeItem('isCustomer');
    localStorage.removeItem('ownerToken');
    localStorage.removeItem('staffToken');
    localStorage.removeItem('customerToken');
    updateLoginUI();
  });

  // Check login status on page load
  updateLoginUI();

  // Nav cart click behavior (placeholder: shows summary banner)
  try {
    const navCartWrap = document.getElementById('navCartWrap'); // Desktop cart
    const navCartWrapMobile = document.getElementById('navCartWrapMobile'); // Mobile cart
    const cartCountEl = document.getElementById('cartCount');
    const cartFlyout = document.getElementById('cartFlyout');
    const cartFlyoutOverlay = document.getElementById('cartFlyoutOverlay');
    const cartFlyoutBody = document.getElementById('cartFlyoutBody');
    const closeCartBtn = document.getElementById('closeCartBtn');

    // Function to open cart flyout
    const openCart = () => {
      cartFlyout.classList.remove('is-hidden');
      cartFlyout.classList.add('show');
      cartFlyoutOverlay.classList.remove('is-hidden');
      cartFlyoutOverlay.classList.add('show');
      renderCartItems();
      // Ensure polling is running whenever cart is open
      startStatusPolling();
    };

    // Open cart flyout - both desktop and mobile cart icons
    if (navCartWrap && cartFlyout && cartFlyoutOverlay) {
      navCartWrap.addEventListener('click', openCart);
    }
    if (navCartWrapMobile && cartFlyout && cartFlyoutOverlay) {
      navCartWrapMobile.addEventListener('click', openCart);
    }

    // Close cart flyout
    const closeCartPanel = () => {
      if (cartFlyout) cartFlyout.classList.remove('show');
      if (cartFlyoutOverlay) {
        cartFlyoutOverlay.classList.remove('show');
        setTimeout(() => cartFlyoutOverlay.classList.add('is-hidden'), 250);
      }
    };
    if (closeCartBtn) closeCartBtn.addEventListener('click', closeCartPanel);
    if (cartFlyoutOverlay) cartFlyoutOverlay.addEventListener('click', closeCartPanel);

    // Refresh status button
    const refreshStatusBtn = document.getElementById('refreshStatusBtn');
    if (refreshStatusBtn) {
      refreshStatusBtn.addEventListener('click', async () => {
        await pollOrderStatuses();
        renderCartItems();
      });
    }

  } catch (e) { /* ignore */ }

// ---------------------------------------------------------------------------
// Shared BA cocktail modal opener — used by initBarCollections & initSeasonalMenu
// ---------------------------------------------------------------------------
function openBarCocktailModal(cocktail) {
  const overlay = document.getElementById('modalOverlay');
  if (!overlay) return;
  const mImg    = document.getElementById('modalImg');
  const mTitle  = document.getElementById('modalTitle');
  const mIng    = document.getElementById('modalIngredients');
  const mInstr  = document.getElementById('modalInstructions');
  const modalEl = overlay.querySelector('.modal');

  const isOwner      = localStorage.getItem('isOwner')    === 'true';
  const isStaff      = localStorage.getItem('isStaff')    === 'true';
  const isPrivileged = isOwner || isStaff;
  const isCustomer   = localStorage.getItem('isCustomer') === 'true';

  if (mImg)   mImg.src = safeImgUrl(cocktail.image_url);
  if (mTitle) mTitle.textContent = cocktail.name || '';

  if (mIng) {
    if (isPrivileged) {
      mIng.innerHTML = (cocktail.ingredients || []).map(i => {
        const amtStr = i.amount != null
          ? `${escHtml(i.amount)}${i.amount_max != null ? '–' + escHtml(i.amount_max) : ''} ${escHtml(i.units)} `
          : '';
        const opt = i.optional ? ' <em>(optional)</em>' : '';
        return `<li>${amtStr}${escHtml(i.name)}${opt}</li>`;
      }).join('');
      if (cocktail.garnish) {
        mIng.innerHTML += `<li class="garnish-line"><em>Garnish: ${escHtml(cocktail.garnish)}</em></li>`;
      }
    } else {
      mIng.innerHTML = (cocktail.ingredients || []).map(i => `<li>${escHtml(i.name)}</li>`).join('');
    }
  }

  if (mInstr) {
    if (isPrivileged) {
      const meta = [];
      if (cocktail.glass)       meta.push(`Glass: ${escHtml(cocktail.glass)}`);
      if (cocktail.method)      meta.push(`Method: ${escHtml(cocktail.method)}`);
      if (cocktail.abv != null) meta.push(`ABV: ~${escHtml(cocktail.abv)}%`);
      const metaHtml = meta.length ? `<p class="cocktail-meta">${meta.join(' · ')}</p>` : '';
      mInstr.innerHTML = cocktail.instructions
        ? metaHtml + escHtml(cocktail.instructions).replace(/\n/g, '<br>')
        : metaHtml;
    } else {
      mInstr.innerHTML = '<p style="font-style:italic;color:#aaa;">Contact me to view detailed measurements and instructions.</p>';
    }
  }

  const orderBtn = document.getElementById('orderBtn');
  if (orderBtn) orderBtn.classList.toggle('is-hidden', !(isCustomer || isPrivileged));
  if (modalEl) modalEl.classList.remove('show-order');
  overlay.classList.add('active');
  document.body.style.overflow = 'hidden';
}

// ---------------------------------------------------------------------------
// Bar Assistant collection integration (cocktails page)
// Fetches targeted collections from /api/bar-cocktails (CF Worker proxy)
// and renders them into #bar-collections.
// ---------------------------------------------------------------------------
async function initBarCollections() {
  const container = document.getElementById('bar-collections');
  if (!container) return;

  const CACHE_KEY = 'barCollectionsCache:' + currentRole();
  const CACHE_TTL = 5 * 60 * 1000;

  let data = null;
  try {
    const cached = sessionStorage.getItem(CACHE_KEY);
    if (cached) {
      const { ts, payload } = JSON.parse(cached);
      if (Date.now() - ts < CACHE_TTL) data = payload;
    }
  } catch { /* ignore */ }

  if (!data) {
    try {
      const baToken = currentAuthToken();
      const resp = await fetch('https://streeter.cc/api/bar-cocktails', {
        headers: baToken ? { 'X-Staff-Token': baToken } : {}
      });
      if (!resp.ok) throw new Error(`${resp.status}`);
      data = await resp.json();
      try { sessionStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), payload: data })); } catch { /* storage full */ }
    } catch (err) {
      console.warn('Bar collections unavailable:', err.message);
      container.innerHTML = '';
      return;
    }
  }

  const collections = data.collections || [];
  if (!collections.length) { container.innerHTML = ''; return; }

  container.innerHTML = '';
  for (const col of collections) {
    if (!col.cocktails || !col.cocktails.length) continue;

    const colId = col.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const wrap = document.createElement('div');
    wrap.className = 'cocktail-wrap ba-collection';

    const heading = document.createElement('h3');
    heading.className = 'cocktail-category';
    heading.id = colId;
    heading.textContent = col.name;
    wrap.appendChild(heading);

    const grid = document.createElement('div');
    grid.className = 'cocktail-grid';

    for (const cocktail of col.cocktails) {
      const card = document.createElement('article');
      card.className = 'cocktail-card ba-card';
      card.dataset.id   = cocktail.slug;
      card.dataset.baId = cocktail.id;

      const taste = cocktail.tags && cocktail.tags.length
        ? `<p class="taste">${cocktail.tags.map(escHtml).join(' \u2022 ')}</p>`
        : '';
      const shortIngr = (cocktail.ingredients || []).map(i => escHtml(i.name)).join(' | ');

      card.innerHTML = `
        <h3>${escHtml(cocktail.name)}</h3>
        <p class="ingredients">${shortIngr}</p>
        ${taste}
      `;

      card.addEventListener('click', () => openBarCocktailModal(cocktail));
      grid.appendChild(card);
    }

    wrap.appendChild(grid);
    container.appendChild(wrap);
  }
}

// ---------------------------------------------------------------------------
// Seasonal Menu integration
// Fetches a single named collection from /api/seasonal-menu (CF Worker proxy)
// and renders it as a flat grid into #seasonal-menu-heading + #seasonal-menu-grid.
// ---------------------------------------------------------------------------
async function initSeasonalMenu() {
  const heading = document.getElementById('seasonal-menu-heading');
  const grid    = document.getElementById('seasonal-menu-grid');
  if (!heading || !grid) return;

  const CACHE_KEY = 'seasonalMenuCache:' + currentRole();
  const CACHE_TTL = 5 * 60 * 1000;

  let data = null;
  try {
    const cached = sessionStorage.getItem(CACHE_KEY);
    if (cached) {
      const { ts, payload } = JSON.parse(cached);
      if (Date.now() - ts < CACHE_TTL) data = payload;
    }
  } catch { /* ignore */ }

  if (!data) {
    try {
      const baToken = currentAuthToken();
      const resp = await fetch('https://streeter.cc/api/seasonal-menu', {
        headers: baToken ? { 'X-Staff-Token': baToken } : {}
      });
      if (!resp.ok) throw new Error(`${resp.status}`);
      data = await resp.json();
      try { sessionStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), payload: data })); } catch { /* storage full */ }
    } catch (err) {
      console.warn('Seasonal menu unavailable:', err.message);
      heading.textContent = 'Seasonal Menu';
      grid.innerHTML = '<p class="ba-load-error">Menu unavailable — check back soon.</p>';
      return;
    }
  }

  heading.textContent = data.collection_name || 'Seasonal Menu';

  const cocktails = data.cocktails || [];
  if (!cocktails.length) {
    grid.innerHTML = '<p class="ba-load-error">No cocktails on the menu right now.</p>';
    return;
  }

  grid.innerHTML = '';
  for (const cocktail of cocktails) {
    const card = document.createElement('article');
    card.className = 'cocktail-card ba-card';
    card.dataset.id   = cocktail.slug;
    card.dataset.baId = cocktail.id;

    const taste = cocktail.tags && cocktail.tags.length
      ? `<p class="taste">${cocktail.tags.map(escHtml).join(' \u2022 ')}</p>`
      : '';
    const shortIngr = (cocktail.ingredients || []).map(i => escHtml(i.name)).join(' | ');

    card.innerHTML = `
      <h3>${escHtml(cocktail.name)}</h3>
      <p class="ingredients">${shortIngr}</p>
      ${taste}
    `;

    card.addEventListener('click', () => openBarCocktailModal(cocktail));
    grid.appendChild(card);
  }
}

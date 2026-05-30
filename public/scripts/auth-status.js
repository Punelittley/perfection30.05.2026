async function updateAuthHeader() {
    const authBtnContainer = document.getElementById('auth-btn-container');
    if (!authBtnContainer) return;

    if (!window.PerfectionApi) {
        authBtnContainer.classList.remove('auth-btn-loading');
        return;
    }

    try {
        const me = await window.PerfectionApi.getMe();
        const user = me && me.user;

        if (user) {
            if (user.email === 'admin131@gmail.com' || user.email === 'admin131.gmail.com') {
                const leftNav = document.querySelectorAll('.nav-menu')[0];
                if (leftNav && !document.getElementById('admin-nav-link')) {
                    const li = document.createElement('li');
                    li.id = 'admin-nav-link';
                    li.innerHTML = '<a href="/admin">Админ-панель</a>';
                    leftNav.appendChild(li);
                }
            }

            authBtnContainer.innerHTML = `
                <a href="/profile" class="profile-link-text" style="font-size: 12px; letter-spacing: 2px; text-transform: uppercase;">Профиль</a>
            `;
        } else {
            window.PerfectionApi.clearSession();
            authBtnContainer.innerHTML = `
                <a href="/auth" class="btn-main">Войти</a>
            `;
            updateCartBadge();
        }

        authBtnContainer.classList.remove('auth-btn-loading');
    } catch (e) {
        console.error('Auth check failed:', e);
        window.PerfectionApi.clearSession();
        authBtnContainer.innerHTML = `
            <a href="/auth" class="btn-main">Войти</a>
        `;
        authBtnContainer.classList.remove('auth-btn-loading');
        updateCartBadge();
    }
}

function updateCartBadge() {
    const cartLinks = document.querySelectorAll('a[href="/cart"]');
    cartLinks.forEach(link => {
        const existingBadge = link.querySelector('.cart-badge');
        if (existingBadge) {
            existingBadge.remove();
        }
    });

    if (window.PerfectionApi && !window.PerfectionApi.getAccessToken()) {
        return;
    }

    const cart = JSON.parse(localStorage.getItem('perfection_cart')) || [];
    const count = cart.length;

    if (count > 0) {
        cartLinks.forEach(link => {
            const badge = document.createElement('span');
            badge.className = 'cart-badge';
            badge.innerText = count;
            link.appendChild(badge);
        });
    }
}


const originalSetItem = localStorage.setItem;
localStorage.setItem = function(key, value) {
    originalSetItem.apply(this, arguments);
    if (key === 'perfection_cart') {
        updateCartBadge();
    }
};

const originalRemoveItem = localStorage.removeItem;
localStorage.removeItem = function(key) {
    originalRemoveItem.apply(this, arguments);
    if (key === 'perfection_cart') {
        updateCartBadge();
    }
};


window.addEventListener('storage', (e) => {
    if (e.key === 'perfection_cart') {
        updateCartBadge();
    }
});


window.updateCartBadge = updateCartBadge;

document.addEventListener('DOMContentLoaded', () => {
    updateAuthHeader();
    updateCartBadge();
});

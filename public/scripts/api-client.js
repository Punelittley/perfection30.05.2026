(function () {
    const TOKEN_KEY = 'perfection_access_token';
    const REFRESH_KEY = 'perfection_refresh_token';

    function migrateLegacySession() {
        if (localStorage.getItem(TOKEN_KEY)) return;
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (!key || !key.startsWith('sb-') || !key.endsWith('-auth-token')) continue;
            try {
                const raw = JSON.parse(localStorage.getItem(key) || '{}');
                const session = raw.currentSession || raw;
                if (session && session.access_token && session.refresh_token) {
                    saveSession(session);
                    return;
                }
            } catch (e) {
                /* ignore */
            }
        }
    }

    function getAccessToken() {
        return localStorage.getItem(TOKEN_KEY) || '';
    }

    function getRefreshToken() {
        return localStorage.getItem(REFRESH_KEY) || '';
    }

    function saveSession(session) {
        if (!session) return;
        localStorage.setItem(TOKEN_KEY, session.access_token || '');
        localStorage.setItem(REFRESH_KEY, session.refresh_token || '');
        if (window.sbClient && session.access_token && session.refresh_token) {
            window.sbClient.auth.setSession({
                access_token: session.access_token,
                refresh_token: session.refresh_token
            }).catch(function () {});
        }
    }

    function clearSession() {
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(REFRESH_KEY);
        if (window.sbClient) {
            window.sbClient.auth.signOut().catch(function () {});
        }
    }

    async function apiFetch(path, options) {
        const opts = options || {};
        const headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
        const token = getAccessToken();
        if (token) {
            headers.Authorization = 'Bearer ' + token;
        }
        const res = await fetch(path, Object.assign({}, opts, { headers: headers }));
        if (res.status === 401 && getRefreshToken()) {
            const refreshed = await refreshSession();
            if (refreshed) {
                headers.Authorization = 'Bearer ' + getAccessToken();
                return fetch(path, Object.assign({}, opts, { headers: headers }));
            }
        }
        return res;
    }

    async function refreshSession() {
        const refreshToken = getRefreshToken();
        if (!refreshToken) return false;
        try {
            const res = await fetch('/api/auth/refresh', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ refresh_token: refreshToken })
            });
            const data = await res.json().catch(function () { return {}; });
            if (!res.ok || !data.session) return false;
            saveSession(data.session);
            return true;
        } catch (e) {
            return false;
        }
    }

    async function getMe() {
        const res = await apiFetch('/api/auth/me');
        if (!res.ok) return null;
        return res.json();
    }

    async function isLoggedIn() {
        if (!getAccessToken()) return false;
        const me = await getMe();
        return !!(me && me.user);
    }

    migrateLegacySession();

    window.PerfectionApi = {
        getAccessToken: getAccessToken,
        saveSession: saveSession,
        clearSession: clearSession,
        apiFetch: apiFetch,
        getMe: getMe,
        isLoggedIn: isLoggedIn,
        refreshSession: refreshSession
    };
})();

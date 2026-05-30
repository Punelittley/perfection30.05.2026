require('dotenv').config();
const express = require('express');
const path = require('path');
const fs = require('fs');
const { createClient } = require('@supabase/supabase-js');
const compression = require('compression');
const app = express();
const PORT = process.env.PORT || 3000;

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://jkdxxmffhazrgndaguhp.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_ANON_KEY || 'sb_publishable_2_fBWfxFd0mDo1pA3Qn8jw_fBdDE0sM';
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const supabaseAdmin = SUPABASE_SERVICE_ROLE_KEY
    ? createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
    : null;
const ADMIN_EMAILS = new Set(['admin131.gmail.com', 'admin131@gmail.com']);

function getBearerToken(req) {
    const authHeader = req.headers.authorization || '';
    return authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
}

async function getAuthUser(req) {
    const token = getBearerToken(req);
    if (!token) return { user: null, token: null, error: 'missing_token' };
    const { data: { user }, error } = await supabase.auth.getUser(token);
    if (error || !user) return { user: null, token, error: error ? error.message : 'invalid_token' };
    return { user, token, error: null };
}

function getDbClient(token) {
    if (supabaseAdmin) return supabaseAdmin;
    return createClient(SUPABASE_URL, SUPABASE_KEY, {
        global: {
            headers: {
                Authorization: `Bearer ${token || ''}`
            }
        },
        auth: { persistSession: false }
    });
}

app.use(compression());
app.use(express.json({ limit: '50mb' }));
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/services', async (req, res) => {
    try {
        const { data, error } = await supabase
            .from('services')
            .select('*')
            .order('created_at', { ascending: false });

        if (error) throw error;
        res.json(data || []);
    } catch (e) {
        console.error('Fetch services error:', e);
        res.status(500).json({ error: 'Failed to fetch services' });
    }
});

app.post('/api/services', async (req, res) => {
    try {
        const authHeader = req.headers.authorization || '';
        const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
        const { data: { user }, error: authError } = await supabase.auth.getUser(token);
        const isAdmin = user && ADMIN_EMAILS.has(user.email || '');

        if (!isAdmin) {
            return res.status(403).json({ error: 'Only admins can add services' });
        }

        const newService = req.body;
        if (!newService.id) {
            newService.id = 'svc_' + Date.now();
        }

        const dbClient = getDbClient(token);
        const { data, error } = await dbClient
            .from('services')
            .upsert(newService)
            .select()
            .single();

        if (error) throw error;
        res.status(201).json(data);
    } catch (e) {
        console.error('Save service error:', e);
        res.status(500).json({ error: 'Failed to save service' });
    }
});

app.put('/api/services/:id', async (req, res) => {
    try {
        const authHeader = req.headers.authorization || '';
        const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
        const { data: { user }, error: authError } = await supabase.auth.getUser(token);
        const isAdmin = user && ADMIN_EMAILS.has(user.email || '');

        if (!isAdmin) {
            return res.status(403).json({ error: 'Only admins can edit services' });
        }

        const updatedService = { ...req.body, id: req.params.id };

        const dbClient = getDbClient(token);
        const { data, error } = await dbClient
            .from('services')
            .upsert(updatedService)
            .select()
            .single();

        if (error) throw error;
        res.status(200).json(data);
    } catch (e) {
        console.error('Update service error:', e);
        res.status(500).json({ error: 'Failed to update service' });
    }
});

app.delete('/api/services/:id', async (req, res) => {
    try {
        const authHeader = req.headers.authorization || '';
        const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
        const { data: { user }, error: authError } = await supabase.auth.getUser(token);
        const isAdmin = user && ADMIN_EMAILS.has(user.email || '');

        if (!isAdmin) {
            return res.status(403).json({ error: 'Only admins can delete services' });
        }

        const dbClient = getDbClient(token);
        const { error } = await dbClient
            .from('services')
            .delete()
            .eq('id', req.params.id);

        if (error) throw error;
        res.json({ message: 'Service deleted' });
    } catch (e) {
        console.error('Delete service error:', e);
        res.status(500).json({ error: 'Failed to delete service' });
    }
});

app.put('/api/admin/users/:id', async (req, res) => {
    try {
        const authHeader = req.headers.authorization || '';
        const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';

        const { data: userData, error: userError } = await supabase.auth.getUser(token);
        if (userError || !userData?.user || !ADMIN_EMAILS.has(userData.user.email || '')) {
            return res.status(403).json({ error: 'Forbidden: Admin access required' });
        }

        const userId = req.params.id;
        const { email, password, ...profileUpdates } = req.body;

        if (email || password) {
            if (!supabaseAdmin) {
                return res.status(500).json({ error: 'Service role key missing on server' });
            }
            const authObj = {};
            if (email) authObj.email = email;
            if (password) authObj.password = password;

            const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(userId, authObj);
            if (authError) throw authError;
        }

        const dbClient = getDbClient(token);
        const { data, error } = await dbClient
            .from('profiles')
            .update(profileUpdates)
            .eq('id', userId)
            .select()
            .single();

        if (error) throw error;
        res.json({ ok: true, data });
    } catch (e) {
        console.error('User update error:', e);
        res.status(500).json({ error: e.message || 'Internal server error' });
    }
});

app.delete('/api/admin/users/:id', async (req, res) => {
    try {
        const authHeader = req.headers.authorization || '';
        const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';

        const { data: userData, error: userError } = await supabase.auth.getUser(token);
        if (userError || !userData?.user || !ADMIN_EMAILS.has(userData.user.email || '')) {
            return res.status(403).json({ error: 'Forbidden: Admin access required' });
        }

        if (!supabaseAdmin) {
            return res.status(500).json({ error: 'Server misconfigured: Missing service role key for user deletion' });
        }

        const userId = req.params.id;

        const { error: profileError } = await supabaseAdmin
            .from('profiles')
            .delete()
            .eq('id', userId);

        const { error: authDeleteError } = await supabaseAdmin.auth.admin.deleteUser(userId);

        if (authDeleteError) {
            console.error('Auth deletion error:', authDeleteError);
            return res.status(500).json({ error: authDeleteError.message });
        }

        res.json({ ok: true, message: 'User deleted successfully' });
    } catch (e) {
        console.error('User deletion crash:', e);
        res.status(500).json({ error: 'Internal server error' });
    }
});

app.get('/api/admin/dashboard', async (req, res) => {
    try {
        const authHeader = req.headers.authorization || '';
        const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
        if (!token) {
            return res.status(401).json({ error: 'missing_token' });
        }

        const { data: userData, error: userError } = await supabase.auth.getUser(token);
        if (userError || !userData || !userData.user) {
            return res.status(401).json({ error: 'invalid_token' });
        }

        const user = userData.user;
        if (!ADMIN_EMAILS.has(user.email || '')) {
            return res.status(403).json({ error: 'forbidden' });
        }

        const dbClient = getDbClient(token);
        const { data: orders, error: ordersError } = await dbClient
            .from('orders')
            .select('*')
            .order('created_at', { ascending: false });

        const { data: profiles, error: profilesError } = await dbClient
            .from('profiles')
            .select('*');

        let authUsers = [];
        if (supabaseAdmin) {
            const { data: { users }, error: authListError } = await supabaseAdmin.auth.admin.listUsers();
            if (!authListError) authUsers = users;
        }

        if (ordersError) {
            return res.status(500).json({
                error: 'db_error',
                ordersError: ordersError ? ordersError.message : null,
                profilesError: profilesError ? profilesError.message : null
            });
        }

        const mergedProfiles = (profiles || []).map(p => {
            const authUser = authUsers.find(u => u.id === p.id);
            return {
                ...p,
                email: authUser ? authUser.email : 'Unknown'
            };
        });

        res.json({
            orders: orders || [],
            profiles: mergedProfiles,
            profilesError: profilesError ? profilesError.message : null
        });
    } catch (e) {
        res.status(500).json({ error: 'server_error' });
    }
});

app.delete('/api/orders/:id', async (req, res) => {
    try {
        const authHeader = req.headers.authorization || '';
        const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
        const orderId = req.params.id;
        if (!token) {
            return res.status(401).json({ error: 'missing_token' });
        }
        if (!orderId) {
            return res.status(400).json({ error: 'missing_order_id' });
        }

        const { data: userData, error: userError } = await supabase.auth.getUser(token);
        if (userError || !userData || !userData.user) {
            return res.status(401).json({ error: 'invalid_token' });
        }

        const user = userData.user;
        const isAdmin = ADMIN_EMAILS.has(user.email || '');
        const dbClient = getDbClient(token);

        let query = dbClient.from('orders').delete().eq('id', orderId);
        if (!isAdmin) {
            query = query.eq('user_id', user.id);
        }
        const { data, error } = await query.select('id');
        
        if (error) {
            console.error('DELETE Error:', error);
            return res.status(500).json({ error: error.message });
        }
        
        if (!data || data.length === 0) {
            const { data: checkData } = await dbClient.from('orders').select('id, user_id').eq('id', orderId).maybeSingle();
            if (!checkData) {
                console.warn(`Order ${orderId} not found`);
                return res.status(404).json({ error: 'order_not_found' });
            } else if (checkData.user_id !== user.id && !isAdmin) {
                console.warn(`Forbidden delete attempt: User ${user.id} on order ${orderId}`);
                return res.status(403).json({ error: 'forbidden' });
            }
            return res.status(404).json({ error: 'order_not_found_or_forbidden' });
        }

        res.json({ ok: true, deletedId: orderId });
    } catch (e) {
        console.error('Cancellation bug:', e);
        res.status(500).json({ error: 'server_error' });
    }
});


app.get('/api/masters', async (req, res) => {
    try {
        const { data: masters, error: mastersError } = await supabase
            .from('masters')
            .select('*')
            .order('created_at', { ascending: false });

        if (mastersError) throw mastersError;

        const { data: categories, error: catsError } = await supabase
            .from('master_categories')
            .select('*');

        if (catsError) throw catsError;

        const combined = (masters || []).map(m => ({
            ...m,
            categories: (categories || []).filter(c => c.master_id === m.id).map(c => c.category)
        }));

        res.json(combined);
    } catch (e) {
        console.error('Fetch masters error:', e);
        res.status(500).json({ error: 'Failed to fetch masters' });
    }
});

app.post('/api/masters', async (req, res) => {
    try {
        const authHeader = req.headers.authorization || '';
        const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
        const { data: { user }, error: authError } = await supabase.auth.getUser(token);
        const isAdmin = user && ADMIN_EMAILS.has(user.email || '');

        if (!isAdmin) {
            return res.status(403).json({ error: 'Only admins can add masters' });
        }

        const { name, photo, bio, categories } = req.body;
        if (!name) {
            return res.status(400).json({ error: 'Name is required' });
        }

        const dbClient = getDbClient(token);
        const { data: master, error: masterError } = await dbClient
            .from('masters')
            .insert({ name, photo, bio })
            .select()
            .single();

        if (masterError) throw masterError;

        if (categories && Array.isArray(categories) && categories.length > 0) {
            const catRows = categories.map(cat => ({
                master_id: master.id,
                category: cat
            }));
            const { error: catInsertError } = await dbClient
                .from('master_categories')
                .insert(catRows);
            if (catInsertError) throw catInsertError;
        }

        res.status(201).json({ ...master, categories: categories || [] });
    } catch (e) {
        console.error('Create master error:', e);
        res.status(500).json({ error: 'Failed to create master' });
    }
});

app.put('/api/masters/:id', async (req, res) => {
    try {
        const authHeader = req.headers.authorization || '';
        const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
        const { data: { user }, error: authError } = await supabase.auth.getUser(token);
        const isAdmin = user && ADMIN_EMAILS.has(user.email || '');

        if (!isAdmin) {
            return res.status(403).json({ error: 'Only admins can edit masters' });
        }

        const masterId = req.params.id;
        const { name, photo, bio, categories } = req.body;

        const dbClient = getDbClient(token);
        const { data: master, error: masterError } = await dbClient
            .from('masters')
            .update({ name, photo, bio })
            .eq('id', masterId)
            .select()
            .single();

        if (masterError) throw masterError;

        const { error: deleteCatsError } = await dbClient
            .from('master_categories')
            .delete()
            .eq('master_id', masterId);

        if (deleteCatsError) throw deleteCatsError;

        if (categories && Array.isArray(categories) && categories.length > 0) {
            const catRows = categories.map(cat => ({
                master_id: masterId,
                category: cat
            }));
            const { error: catInsertError } = await dbClient
                .from('master_categories')
                .insert(catRows);
            if (catInsertError) throw catInsertError;
        }

        res.json({ ...master, categories: categories || [] });
    } catch (e) {
        console.error('Update master error:', e);
        res.status(500).json({ error: 'Failed to update master' });
    }
});

app.delete('/api/masters/:id', async (req, res) => {
    try {
        const authHeader = req.headers.authorization || '';
        const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
        const { data: { user }, error: authError } = await supabase.auth.getUser(token);
        const isAdmin = user && ADMIN_EMAILS.has(user.email || '');

        if (!isAdmin) {
            return res.status(403).json({ error: 'Only admins can delete masters' });
        }

        const masterId = req.params.id;
        const dbClient = getDbClient(token);

        const { error } = await dbClient
            .from('masters')
            .delete()
            .eq('id', masterId);

        if (error) throw error;

        res.json({ message: 'Master deleted' });
    } catch (e) {
        console.error('Delete master error:', e);
        res.status(500).json({ error: 'Failed to delete master' });
    }
});


app.get('/api/auth/me', async (req, res) => {
    try {
        const { user, token, error } = await getAuthUser(req);
        if (!user) {
            return res.status(401).json({ error: error || 'unauthorized' });
        }

        const dbClient = getDbClient(token);
        const { data: profile } = await dbClient
            .from('profiles')
            .select('*')
            .eq('id', user.id)
            .maybeSingle();

        const { data: orders } = await dbClient
            .from('orders')
            .select('*')
            .eq('user_id', user.id)
            .order('created_at', { ascending: false });

        res.json({ user, profile: profile || null, orders: orders || [] });
    } catch (e) {
        console.error('Auth me error:', e);
        res.status(500).json({ error: 'server_error' });
    }
});

app.post('/api/auth/refresh', async (req, res) => {
    try {
        const refreshToken = req.body && req.body.refresh_token;
        if (!refreshToken) {
            return res.status(400).json({ error: 'missing_refresh_token' });
        }

        const { data, error } = await supabase.auth.refreshSession({ refresh_token: refreshToken });
        if (error) {
            return res.status(401).json({ error: error.message });
        }

        res.json({ session: data.session, user: data.user });
    } catch (e) {
        console.error('Refresh error:', e);
        res.status(500).json({ error: 'server_error' });
    }
});

app.put('/api/me/profile', async (req, res) => {
    try {
        const { user, token, error } = await getAuthUser(req);
        if (!user) {
            return res.status(401).json({ error: error || 'unauthorized' });
        }

        const { full_name, phone, birthdate } = req.body || {};
        const normalizedBirthdate = birthdate || null;
        
        const authResponse = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`,
                'apikey': SUPABASE_KEY
            },
            body: JSON.stringify({
                data: {
                    full_name: full_name || null,
                    phone: phone || null,
                    birthdate: normalizedBirthdate
                }
            })
        });

        if (!authResponse.ok) {
            const authUpdateError = await authResponse.json();
            return res.status(400).json({ error: authUpdateError.message || authUpdateError.msg || 'Auth update error' });
        }

        const dbClient = getDbClient(token);
        const { data: profile, error: profileError } = await dbClient
            .from('profiles')
            .upsert({
                id: user.id,
                full_name: full_name,
                phone: phone,
                birthdate: normalizedBirthdate,
                updated_at: new Date().toISOString()
            })
            .select()
            .single();

        if (profileError) {
            return res.status(500).json({ error: profileError.message });
        }

        res.json({ ok: true, profile });
    } catch (e) {
        console.error('Profile update error:', e);
        res.status(500).json({ error: 'server_error' });
    }
});

app.put('/api/me/password', async (req, res) => {
    try {
        const { user, token, error } = await getAuthUser(req);
        if (!user) {
            return res.status(401).json({ error: error || 'unauthorized' });
        }

        const { password } = req.body || {};
        if (!password || password.length < 6) {
            return res.status(400).json({ error: 'Пароль должен быть не менее 6 символов' });
        }

        const authResponse = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`,
                'apikey': SUPABASE_KEY
            },
            body: JSON.stringify({ password })
        });

        if (!authResponse.ok) {
            const updateError = await authResponse.json();
            return res.status(400).json({ error: updateError.message || updateError.msg || 'Password update error' });
        }

        const updateData = await authResponse.json();
        res.json({ ok: true, session: null, user: updateData });
    } catch (e) {
        console.error('Password update error:', e);
        res.status(500).json({ error: 'server_error' });
    }
});

app.post('/api/orders', async (req, res) => {
    try {
        const { user, token, error } = await getAuthUser(req);
        if (!user) {
            return res.status(401).json({ error: error || 'unauthorized' });
        }

        const { items, total_price } = req.body || {};
        if (!items || !Array.isArray(items) || items.length === 0) {
            return res.status(400).json({ error: 'empty_cart' });
        }

        const dbClient = getDbClient(token);
        const { data, error: insertError } = await dbClient
            .from('orders')
            .insert({
                user_id: user.id,
                items: items,
                total_price: total_price
            })
            .select()
            .single();

        if (insertError) {
            return res.status(500).json({ error: insertError.message });
        }

        res.status(201).json(data);
    } catch (e) {
        console.error('Create order error:', e);
        res.status(500).json({ error: 'server_error' });
    }
});

app.post('/api/auth/signup', async (req, res) => {
    try {
        let { email, password, name, phone } = req.body || {};
        email = (email || '').trim();
        name = (name || '').trim();
        phone = (phone || '').trim();

        if (!email || !password || !name || !phone) {
            return res.status(400).json({ error: 'Пожалуйста, заполните все поля' });
        }

        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(email)) {
            return res.status(400).json({ error: 'Некорректный Email' });
        }

        const nameRegex = /^[A-Za-zА-Яа-яЁё\s\-]{2,50}$/;
        if (!nameRegex.test(name)) {
            return res.status(400).json({ error: 'Имя может содержать только буквы и дефис (от 2 до 50 символов)' });
        }

        const phoneDigits = phone.replace(/\D/g, '');
        if (phoneDigits.length !== 11) {
            return res.status(400).json({ error: 'Некорректный номер телефона' });
        }

        const passwordRegex = /^(?=.*[a-zа-яё])(?=.*[A-ZА-ЯЁ])(?=.*\d).{8,}$/;
        if (!passwordRegex.test(password)) {
            return res.status(400).json({ error: 'Пароль должен быть от 8 символов, содержать заглавную букву и цифру' });
        }

        const { data, error } = await supabase.auth.signUp({
            email,
            password,
            options: {
                data: {
                    full_name: name,
                    phone: phone
                }
            }
        });

        if (error) {
            return res.status(400).json({ error: error.message });
        }

        res.json({
            user: data.user,
            session: data.session
        });
    } catch (e) {
        console.error('Signup proxy error:', e);
        res.status(500).json({ error: 'Сервер недоступен. Попробуйте позже или смените сеть (Wi‑Fi).' });
    }
});

app.post('/api/auth/login', async (req, res) => {
    try {
        let { email, password } = req.body || {};
        email = (email || '').trim();

        if (!email || !password) {
            return res.status(400).json({ error: 'Введите email и пароль' });
        }

        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(email)) {
            return res.status(400).json({ error: 'Некорректный Email' });
        }

        const { data, error } = await supabase.auth.signInWithPassword({
            email,
            password
        });

        if (error) {
            return res.status(400).json({ error: error.message });
        }

        res.json({
            user: data.user,
            session: data.session
        });
    } catch (e) {
        console.error('Login proxy error:', e);
        res.status(500).json({ error: 'Сервер недоступен. Попробуйте позже или смените сеть (Wi‑Fi).' });
    }
});

app.get('/', (req, res) => {

    res.sendFile(path.join(__dirname, 'public', 'pages', 'index.html'));
});

app.get('/auth', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'pages', 'auth.html'));
});

app.get('/profile', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'pages', 'profile.html'));
});

app.get('/services', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'pages', 'services.html'));
});

app.get('/about', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'pages', 'about.html'));
});

app.get('/service-info', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'pages', 'service_info.html'));
});

app.get('/cart', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'pages', 'cart.html'));
});

app.get('/gallery', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'pages', 'gallery.html'));
});

app.get('/contacts', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'pages', 'contacts.html'));
});

app.get('/admin', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'pages', 'admin.html'));
});

process.on('uncaughtException', (err) => {
    console.error('CRITICAL: Uncaught Exception:', err);
});

process.on('unhandledRejection', (reason, promise) => {
    console.error('CRITICAL: Unhandled Rejection at:', promise, 'reason:', reason);
});

module.exports = app;

if (!process.env.VERCEL) {
    app.listen(PORT, (err) => {
        if (err) {
            console.error('Failed to start server:', err);
            process.exit(1);
        }
        console.log(`
    Главная:  http://localhost:${PORT}
    `);
    });
}
const http = require('http');
const fs = require('fs');
const path = require('path');
const { Server } = require('socket.io');

const httpServer = http.createServer((req, res) => {
  const file = path.join(__dirname, 'index.html');
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end('Р¤Р°Р№Р» РЅРµ РЅР°Р№РґРµРЅ'); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(data);
  });
});

const io = new Server(httpServer, { cors: { origin: '*' }, maxHttpBufferSize: 1e8 });
const online = {};
const ALL_USERS_FILE = path.join(__dirname, 'users.json');
const AVATARS_FILE = path.join(__dirname, 'avatars.json');
const GROUPS_FILE = path.join(__dirname, 'groups.json');
const PHONES_FILE = path.join(__dirname, 'phones.json');
const MESSAGES_FILE = path.join(__dirname, 'messages.json');
const CONTACTS_FILE = path.join(__dirname, 'contacts.json');

let allMessages = {};
let hasMessaged = {};
function loadMessages() { try { return JSON.parse(fs.readFileSync(MESSAGES_FILE, 'utf8')); } catch (e) { return {}; } }
function saveMessages() { try { fs.writeFileSync(MESSAGES_FILE, JSON.stringify(allMessages)); } catch (e) {} }
function loadContacts() { try { return JSON.parse(fs.readFileSync(CONTACTS_FILE, 'utf8')); } catch (e) { return {}; } }
function saveContacts() { try { fs.writeFileSync(CONTACTS_FILE, JSON.stringify(hasMessaged)); } catch (e) {} }
allMessages = loadMessages();
hasMessaged = loadContacts();

function msgKey(a, b) { return String(a).toLowerCase() + '>' + String(b).toLowerCase(); }
function markMessaged(from, to) {
  const f = String(from).toLowerCase(), t = String(to).toLowerCase();
  if (!hasMessaged[f]) hasMessaged[f] = {};
  hasMessaged[f][t] = true;
  saveContacts();
}
function messagesWith(a, b) {
  const ab = allMessages[msgKey(a, b)] || [];
  const ba = allMessages[msgKey(b, a)] || [];
  return ab.map((m) => Object.assign({}, m)).concat(ba.map((m) => Object.assign({}, m)))
    .sort((x, y) => (x.t || 0) - (y.t || 0));
}

function loadPhones() { try { return JSON.parse(fs.readFileSync(PHONES_FILE, 'utf8')); } catch (e) { return {}; } }
function savePhones() { try { fs.writeFileSync(PHONES_FILE, JSON.stringify(phones)); } catch (e) {} }
let phones = loadPhones();

function loadGroups() {
  try { return JSON.parse(fs.readFileSync(GROUPS_FILE, 'utf8')); } catch (e) { return []; }
}
function saveGroups() {
  try { fs.writeFileSync(GROUPS_FILE, JSON.stringify(groups)); } catch (e) {}
}
let groups = loadGroups();

function groupFor(userLower) {
  return groups.filter((g) => g.members.map((m) => m.toLowerCase()).includes(userLower));
}

function loadAvatars() {
  try { return JSON.parse(fs.readFileSync(AVATARS_FILE, 'utf8')); } catch (e) { return {}; }
}
function saveAvatars() {
  try { fs.writeFileSync(AVATARS_FILE, JSON.stringify(avatars)); } catch (e) {}
}

const avatars = loadAvatars();

function loadAllUsers() {
  try { return JSON.parse(fs.readFileSync(ALL_USERS_FILE, 'utf8')); } catch (e) { return []; }
}
function saveAllUsers() {
  try { fs.writeFileSync(ALL_USERS_FILE, JSON.stringify(registeredUsers)); } catch (e) {}
}

// Р’СЃРµ РєРѕРіРґР°-Р»РёР±Рѕ Р·Р°СЂРµРіРёСЃС‚СЂРёСЂРѕРІР°РЅРЅС‹Рµ СЋР·РµСЂРЅРµР№РјС‹ (РґР»СЏ СѓРЅРёРєР°Р»СЊРЅРѕСЃС‚Рё РЅР°РІСЃРµРіРґР°)
let registeredUsers = loadAllUsers();

const ACCOUNTS_FILE = path.join(__dirname, 'accounts.json');
const crypto = require('crypto');
let accounts = {};
function loadAccounts() { try { return JSON.parse(fs.readFileSync(ACCOUNTS_FILE, 'utf8')); } catch (e) { return {}; } }
function saveAccounts() { try { fs.writeFileSync(ACCOUNTS_FILE, JSON.stringify(accounts)); } catch (e) {} }
function hashPass(p) { return crypto.createHash('sha256').update(String(p || '')).digest('hex'); }
accounts = loadAccounts();

// ==== BAN system: ник + IP, банить может только админ ====
const BANNED_FILE = path.join(__dirname, 'banned.json');
function loadBanned() {
  try { const d = JSON.parse(fs.readFileSync(BANNED_FILE, 'utf8')); return { ip: d.ip || [], users: d.users || [] }; }
  catch (e) { return { ip: [], users: [] }; }
}
let banned = loadBanned();
function saveBanned() { try { fs.writeFileSync(BANNED_FILE, JSON.stringify({ ip: banned.ip, users: banned.users })); } catch (e) {} }
function getIP(socket) {
  const fwd = String((socket.handshake.headers && socket.handshake.headers['x-forwarded-for']) || '').split(',')[0].trim();
  return fwd || (socket.handshake.address || '');
}
const ADMIN = String(process.env.ADMIN_USER || 'admin').toLowerCase();
let userIP = {}; // ник -> IP, чтобы знать IP при бане

function sendTo(username, event, data) {
  const id = online[(username || '').toLowerCase()];
  if (id) io.to(id).emit(event, data);
}
function emitSelf(socket) { socket.emit('who-is-admin', { admin: ADMIN }); }

io.on('connection', (socket) => {
  // Регистрация нового аккаунта: юзернейм, имя, фамилия, пароль
  socket.on('register-account', (data, callback) => {
    const ip = getIP(socket);
    if (banned.ip.includes(ip) || banned.users.includes(String(data.username || '').toLowerCase())) {
      if (callback) callback({ ok: false, error: 'banned' }); return;
    }
    const username = String(data.username || '').trim().replace(/^@/, '').replace(/\s+/g, ' ');
    const name = String(data.name || '').trim();
    const surname = String(data.surname || '').trim();
    const password = String(data.password || '');
    if (!username || !password) { if (callback) callback({ ok: false, error: 'empty' }); return; }
    if (name.length > 50 || surname.length > 50) { if (callback) callback({ ok: false, error: 'len' }); return; }
    const lower = username.toLowerCase();
    if (accounts[lower]) { if (callback) callback({ ok: false, error: 'taken' }); return; }
    accounts[lower] = { username: username, name: name, surname: surname, passHash: hashPass(password) };
    saveAccounts();
    if (!registeredUsers.some((u) => u.toLowerCase() === lower)) { registeredUsers.push(username); saveAllUsers(); }
    // Вход сразу после регистрации
    online[lower] = socket.id;
    socket.username = lower;
    userIP[lower] = ip;
    socket.emit('my-avatar', avatars[lower] || null);
    socket.emit('groups-list', groupFor(lower));
    io.emit('user-list', { users: registeredUsers, avatars: avatars, phones: phones });
    if (callback) callback({ ok: true, username: username, name: name, surname: surname });
    emitSelf(socket);
    console.log('Зарегистрирован:', username);
  });

  // Вход существующего пользователя: юзернейм + пароль
  socket.on('login-account', (data, callback) => {
    const ip = getIP(socket);
    const lowerTmp = String(data.username || '').trim().replace(/^@/, '').replace(/\s+/g, ' ').toLowerCase();
    if (banned.ip.includes(ip) || banned.users.includes(lowerTmp)) {
      if (callback) callback({ ok: false, error: 'banned' }); return;
    }
    const username = String(data.username || '').trim().replace(/^@/, '').replace(/\s+/g, ' ');
    const password = String(data.password || '');
    if (!username || !password) { if (callback) callback({ ok: false, error: 'empty' }); return; }
    const lower = username.toLowerCase();
    const acc = accounts[lower];
    if (online[lower] && online[lower] !== socket.id) { if (callback) callback({ ok: false, error: 'online' }); return; }
    if (!acc || acc.passHash !== hashPass(password)) {
      if (callback) callback({ ok: false, error: 'badcred' });
      return;
    }
    online[lower] = socket.id;
    socket.username = lower;
    userIP[lower] = ip;
    socket.emit('my-avatar', avatars[lower] || null);
    socket.emit('groups-list', groupFor(lower));
    io.emit('user-list', { users: registeredUsers, avatars: avatars, phones: phones });
    if (callback) callback({ ok: true, username: acc.username, name: acc.name, surname: acc.surname });
    emitSelf(socket);
    console.log('Вошел:', username);
  });
  // РџСЂРѕРІРµСЂРєР° СѓРЅРёРєР°Р»СЊРЅРѕСЃС‚Рё СЋР·РµСЂРЅРµР№РјР° РїСЂРё РІС…РѕРґРµ
  socket.on('check-user-name', (nameRaw, callback) => {
    const name = String(nameRaw || '').trim().replace(/^@/, '').replace(/\s+/g, ' ');
    if (!name) { if (callback) callback({ taken: false }); return; }
    const lower = name.toLowerCase();
    const acc = accounts[lower];
    if (acc) { if (callback) callback({ taken: true }); }
    else { if (callback) callback({ taken: false }); }
  });
socket.on('try-register', (usernameRaw, callback) => {
    const ip = getIP(socket);
    const lowerT = String(usernameRaw || '').trim().replace(/^@/, '').replace(/\s+/g, ' ').toLowerCase();
    if (banned.ip.includes(ip) || banned.users.includes(lowerT)) {
      if (callback) callback({ ok: false, error: 'banned' }); return;
    }
    const username = (usernameRaw || '').trim().replace(/^@/, '').replace(/\s+/g, ' ');
    if (!username) { if (callback) callback({ ok: false, error: 'empty' }); return; }
    const lower = username.toLowerCase();
    if (online[lower] && online[lower] !== socket.id) {
      if (callback) callback({ ok: false, error: 'taken' }); return;
    }
    if (!registeredUsers.some((u) => u.toLowerCase() === lower)) {
      registeredUsers.push(username);
      saveAllUsers();
    }
online[lower] = socket.id;
    socket.username = lower;
    userIP[lower] = ip;
    socket.emit('who-is-admin', { admin: ADMIN });
    if (callback) callback({ ok: true, username: username });
    socket.emit('my-avatar', avatars[lower] || null);
    socket.emit('groups-list', groupFor(lower));
    io.emit('user-list', { users: registeredUsers, avatars: avatars, phones: phones });
    console.log('РџРѕРґРєР»СЋС‡РёР»СЃСЏ:', username);
  });

socket.on('register', (username) => {
    const key = (username || '').toLowerCase();
    const ip = getIP(socket);
    if (banned.ip.includes(ip) || banned.users.includes(key)) {
      socket.emit('banned-feedback', { error: 'banned' });
      socket.disconnect(true);
      return;
    }
    if (socket.username) delete online[socket.username];
    online[key] = socket.id;
    socket.username = key;
    userIP[key] = ip;
    socket.emit('who-is-admin', { admin: ADMIN });
    socket.emit('my-avatar', avatars[key] || null);
    socket.emit('groups-list', groupFor(key));
    io.emit('user-list', { users: registeredUsers, avatars: avatars, phones: phones });
    // Отдать историю чатов после входа
    const hist = [];
    const reqs = [];
    const seen = {};
    Object.keys(allMessages).forEach((k) => { if (k.includes('>' + key)) { const parts = k.split('>'); const peer = parts[0] === key ? parts[1] : parts[0]; const pl = parts[0] === key ? parts[1] : parts[0]; const low = pl.toLowerCase(); if (seen[low]) return; seen[low] = true; const myMsg = hasMessaged[key] && hasMessaged[key][low]; const theirMsg = hasMessaged[low] && hasMessaged[low][key]; const accepted = !!(myMsg && theirMsg); if (accepted) hist.push({ peer, messages: messagesWith(key, peer) }); else reqs.push({ sender: peer, messages: messagesWith(key, peer) }); } });
    socket.emit('history-delivery', hist);
    socket.emit('requests-delivery', reqs);
  });

  // РЎРѕР·РґР°РЅРёРµ РіСЂСѓРїРїС‹/РєР°РЅР°Р»Р°
  socket.on('create-group', (data) => {
    const { name, type, members } = data || {};
    if (!name) return;
    const id = 'g' + Date.now() + Math.floor(Math.random() * 1000);
    const memberList = [socket.username].concat((members || []).map((m) => String(m).toLowerCase()));
    const uniqueMembers = [];
    memberList.forEach((m) => { if (!uniqueMembers.includes(m)) uniqueMembers.push(m); });
    const group = { id: id, name: String(name), type: type === 'channel' ? 'channel' : 'group', owner: socket.username, members: uniqueMembers };
    groups.push(group);
    saveGroups();
    uniqueMembers.forEach((m) => {
      const idSocket = online[m];
      if (idSocket) io.to(idSocket).emit('group-invite', group);
    });
    socket.emit('group-invite', group);
  });

  // РЈСЃС‚Р°РЅРѕРІРєР° Р°РІР°С‚Р°СЂРєРё
socket.on('set-avatar', (data) => {
    const key = (socket.username || '').toLowerCase();
    if (!key) return;
    avatars[key] = String(data.avatar || '').slice(0, 2000000);
    saveAvatars();
    io.emit('user-list', { users: registeredUsers, avatars: avatars, phones: phones });
  });

  socket.on('set-phone', (data) => {
    const key = (socket.username || '').toLowerCase();
    if (!key) return;
    phones[key] = String(data.phone || '');
    savePhones();
    io.emit('user-list', { users: registeredUsers, avatars: avatars, phones: phones });
  });

  socket.on('rename-user', (data) => {
    const oldKey = (socket.username || '').toLowerCase();
    const newName = (data.username || '').trim().replace(/^@/, '').replace(/\s+/g, ' ');
    if (!oldKey || !newName) return;
    const newKey = newName.toLowerCase();
    if (newKey === oldKey) return;
    if (online[newKey] && online[newKey] !== socket.id) { socket.emit('rename-fail'); return; }
    // Обновляем в registeredUsers
    const idx = registeredUsers.findIndex((u) => u.toLowerCase() === oldKey);
    if (idx !== -1) registeredUsers[idx] = newName; else registeredUsers.push(newName);
    saveAllUsers();
    if (avatars[oldKey]) { avatars[newKey] = avatars[oldKey]; delete avatars[oldKey]; saveAvatars(); }
    if (phones[oldKey]) { phones[newKey] = phones[oldKey]; delete phones[oldKey]; savePhones(); }
    delete online[oldKey];
    online[newKey] = socket.id;
    socket.username = newKey;
    socket.emit('my-avatar', avatars[newKey] || null);
    socket.emit('renamed', { username: newName });
    io.emit('user-list', { users: registeredUsers, avatars: avatars, phones: phones });
  });

socket.on('message', (data) => {
    const from = String(data.from || '');
    const to = String(data.to || '');
    if (!from || !to) return;
    const hasAudio = data.audio !== undefined && data.audio !== null && data.audio !== '';
    const hasFile = data.file !== undefined && data.file !== null && data.file !== '';
    const msg = {
      from: from,
      text: data.text || '',
      audio: hasAudio ? data.audio : null,
      audioMime: data.audioMime || null,
      file: hasFile ? data.file : null,
      fileName: data.fileName || null,
      fileMime: data.fileMime || null,
      reply: data.reply || '',
      replyTo: data.replyTo || '',
      t: Date.now()
    };
    // Храним в файле пары "отправитель > получатель"
    const k = msgKey(from, to);
    if (!allMessages[k]) allMessages[k] = [];
    allMessages[k].push({ text: msg.text, audio: data.audio, audioMime: data.audioMime, file: data.file, fileName: data.fileName, fileMime: data.fileMime, reply: data.reply, replyTo: data.replyTo, t: msg.t });
    saveMessages();
    markMessaged(from, to); // отправитель писал получателю
    // Определяем "принят ли чат": получатель ранее писал отправителю?
    const accepted = !!(hasMessaged[to.toLowerCase()] && hasMessaged[to.toLowerCase()][from.toLowerCase()]);
    console.log(`[message] to=${to} from=${from} audio=${hasAudio} file=${hasFile} size=${msg.text.length} accepted=${accepted}`);
    if (accepted) {
      sendTo(to, 'message', msg);
    } else {
      // Это запрос: доставляем только если получатель онлайн
      sendTo(to, 'request-new', msg);
    }
  });

  // Индикатор «печатает»
  socket.on('typing', (data) => {
    sendTo(data.to, 'typing', { from: data.from });
  });
  socket.on('read-receipt', (data) => {
    sendTo(data.to, 'read-receipt', { from: data.from });
  });

  // Собеседник открыл/ответил на запрос: помечаем чат принятым и доставляем историю
  socket.on('accept-request', (data) => {
    const me = (socket.username || '').toLowerCase();
    const peer = String(data.peer || '').toLowerCase();
    if (!me || !peer) return;
    markMessaged(me, peer);
    markMessaged(peer, me); // принимаем чат с обеих сторон
    socket.emit('history-delivery', [{ peer: peer, messages: messagesWith(me, peer) }]);
    sendTo(peer, 'chat-accepted', { by: me });
  });

  // Редактирование сообщения
  socket.on('edit-message', (data) => {
    sendTo(data.to, 'edit-message', { from: data.from, text: String(data.text || '') });
  });

  // ==== Бан по ник+IP (только админ) ====
  socket.on('ban-user', (data, callback) => {
    const admin = (socket.username || '').toLowerCase();
    if (admin !== ADMIN) { if (callback) callback({ ok: false, error: 'forbidden' }); return; }
    const target = String(data.username || '').toLowerCase();
    if (!target || target === ADMIN) { if (callback) callback({ ok: false, error: 'bad' }); return; }
    if (!banned.users.includes(target)) banned.users.push(target);
    const ip = userIP[target] || '';
    if (ip && !banned.ip.includes(ip)) banned.ip.push(ip);
    saveBanned();
    // Разлогиниваем забаненного, если онлайн
    const victimSid = online[target];
    if (victimSid) {
      const victim = io.sockets.sockets.get(victimSid);
      if (victim) { victim.emit('banned-feedback', { error: 'banned', admin: admin }); victim.disconnect(true); }
    }
    delete online[target];
    console.log('Забанен:', target, 'IP:', ip);
    if (callback) callback({ ok: true, username: target, ip: ip });
  });

  // Просмотр списка банов (только админ)
  socket.on('unban-user', (data, callback) => {
    const admin = (socket.username || '').toLowerCase();
    if (admin !== ADMIN) { if (callback) callback({ ok: false, error: 'forbidden' }); return; }
    const target = String(data.username || '').toLowerCase();
    banned.users = banned.users.filter((u) => u !== target);
    saveBanned();
    if (callback) callback({ ok: true });
  });

  // РЎРѕРѕР±С‰РµРЅРёРµ РІ РіСЂСѓРїРїСѓ/РєР°РЅР°Р» вЂ” СЂР°СЃСЃС‹Р»Р°РµС‚СЃСЏ РІСЃРµРј СѓС‡Р°СЃС‚РЅРёРєР°Рј
  socket.on('group-message', (data) => {
    const gid = String(data.groupId || '');
    const group = groups.find((g) => g.id === gid);
    if (!group) return;
const hasAudio = data.audio !== undefined && data.audio !== null && data.audio !== '';
    const hasFile = data.file !== undefined && data.file !== null && data.file !== '';
    const payload = { groupId: gid, from: socket.username, text: data.text || '',
      audio: hasAudio ? data.audio : null, audioMime: data.audioMime || null,
      file: hasFile ? data.file : null, fileName: data.fileName || null, fileMime: data.fileMime || null,
      reply: data.reply || '', replyTo: data.replyTo || '' };
    group.members.forEach((m) => {
      const idSocket = online[m];
      if (idSocket) io.to(idSocket).emit('group-message', payload);
    });
  });

  socket.on('call-user', (data) => sendTo(data.to, 'incoming-call', { from: data.from }));
  socket.on('call-offer', (data) => sendTo(data.to, 'call-offer', { from: data.from, offer: data.offer }));
  socket.on('call-answer', (data) => sendTo(data.to, 'call-answer', { from: data.from, answer: data.answer }));
  socket.on('ice-candidate', (data) => sendTo(data.to, 'ice-candidate', { from: data.from, candidate: data.candidate }));
  socket.on('call-end', (data) => sendTo(data.to, 'call-ended', { from: data.from }));

  socket.on('disconnect', () => {
    if (socket.username) delete online[socket.username];
    console.log('РћС‚РєР»СЋС‡РёР»СЃСЏ:', socket.username);
  });
});

const PORT = process.env.PORT || 3000;
httpServer.listen(PORT, () => {
  console.log('РЎРµСЂРІРµСЂ Р·Р°РїСѓС‰РµРЅ: http://localhost:' + PORT);
});

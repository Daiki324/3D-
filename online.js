// PeerJS carries invitations and inputs. The host calculates the match.
const FriendPlay = (() => {
  const storageKey = 'badminton-friends-v1';
  const protocol = 1;
  const peerPrefix = 'aero-badminton-v1-';
  const connectTimeout = 18000;

  function readProfile() {
    try {
      return JSON.parse(localStorage.getItem(storageKey)) || {};
    } catch {
      return {};
    }
  }

  function cleanCode(value) {
    if (typeof value !== 'string') return null;
    const code = value.replace(/[\s-]/g, '').toLowerCase();
    return /^[0-9a-f]{16}$/.test(code) ? code : null;
  }

  function nameOf(value) {
    return typeof value === 'string' ? value.trim().slice(0, 18) : '';
  }

  const saved = readProfile();
  const code = cleanCode(saved.code) || Array.from(
    crypto.getRandomValues(new Uint8Array(8)), byte => byte.toString(16).padStart(2, '0'),
  ).join('');
  let name = nameOf(saved.name);
  let friends = Array.isArray(saved.friends) ? saved.friends.slice(0, 30).flatMap(friend => {
    const id = cleanCode(friend?.id);
    return id && id !== code ? [{ id, name: nameOf(friend.name) }] : [];
  }) : [];

  function persist() {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ code, name, friends }));
    } catch {
      // Invite and play still work in a browser that disallows persistence.
    }
  }
  persist();

  function saveFriend(value, label) {
    const id = cleanCode(value);
    if (!id || id === code) return false;
    const existing = friends.find(friend => friend.id === id);
    friends = [{ id, name: nameOf(label) || existing?.name || '' },
      ...friends.filter(friend => friend.id !== id)].slice(0, 30);
    persist();
    return true;
  }

  function forget(id) {
    friends = friends.filter(friend => friend.id !== id);
    persist();
  }

  function setName(value) {
    name = nameOf(value);
    persist();
  }

  function formatCode(id) {
    return id.toUpperCase().match(/.{4}/g).join('-');
  }

  function invitation() {
    const url = new URL(location.href);
    url.search = '';
    url.hash = '';
    url.searchParams.set('friend', code);
    return url.href;
  }

  const slots = ['cpu', 'ally', 'rival'];

  function create(callbacks) {
    const connections = new Map();
    let peer;
    let deadline = 0;
    let role = null;
    let mode = 'idle';
    let doubles = false;
    let playing = false;
    let guestSlot;

    function notify(message) {
      callbacks.status({ mode, role, playing, doubles, message,
        participants: [...connections.values()].filter(entry => entry.slot).map(entry => entry.name) });
    }

    function stop(message = '') {
      clearTimeout(deadline);
      const currentPeer = peer;
      const wasPlaying = playing;
      peer = null;
      playing = false;
      role = null;
      mode = 'idle';
      guestSlot = null;
      for (const entry of connections.values()) clearTimeout(entry.deadline);
      connections.clear();
      currentPeer?.destroy();
      notify(message);
      if (wasPlaying) callbacks.stop();
    }

    function setDeadline(owner) {
      clearTimeout(deadline);
      deadline = setTimeout(() => {
        if (owner === peer && mode === 'connecting') {
          stop('接続に時間がかかっています。相手が待機中か、通信環境を確認してください。');
        }
      }, connectTimeout);
    }

    function sendTo(entry, message) {
      if (!entry?.connection.open) return;
      if (message.kind === 'frame' && entry.connection.dataChannel?.bufferedAmount > 65536) return;
      try { entry.connection.send(message); } catch { closeEntry(entry); }
    }

    function broadcast(message) {
      for (const entry of connections.values()) if (entry.slot) sendTo(entry, message);
    }

    function closeEntry(entry) {
      if (connections.get(entry.id) !== entry) return;
      connections.delete(entry.id);
      clearTimeout(entry.deadline);
      entry.connection.close();
      if (role === 'guest' || (playing && ![...connections.values()].some(item => item.slot))) {
        stop('相手との通信が終了しました。');
      } else {
        notify(playing ? `${entry.name} さんが退出しました。空いた枠はCPUが担当します。` : '対戦待機中です。');
      }
    }

    function admit(entry, message) {
      if (playing || message.kind !== 'hello' || message.protocol !== protocol) {
        sendTo(entry, { kind: 'rejected', reason: playing ? 'すでに試合が始まっています。'
          : 'ゲームのバージョンが異なります。ページを再読み込みしてください。' });
        closeEntry(entry);
        return;
      }
      const occupied = new Set([...connections.values()].map(item => item.slot));
      entry.slot = slots.slice(0, doubles ? 3 : 1).find(slot => !occupied.has(slot));
      if (!entry.slot) {
        sendTo(entry, { kind: 'rejected', reason: 'この部屋は満員です。' });
        closeEntry(entry);
        return;
      }
      clearTimeout(entry.deadline);
      entry.name = nameOf(message.name) || 'プレイヤー';
      saveFriend(entry.id, entry.name);
      sendTo(entry, { kind: 'welcome', protocol, slot: entry.slot, name, doubles });
      notify(`${entry.name} さんが参加しました。`);
    }

    function receive(entry, message) {
      if (!message || typeof message !== 'object') return;
      if (role === 'host') {
        if (!entry.slot) admit(entry, message);
        else if (playing) callbacks.message(message, entry.slot, 'host');
        return;
      }
      if (message.kind === 'rejected') {
        stop(typeof message.reason === 'string' ? message.reason.slice(0, 80) : '参加できませんでした。');
      } else if (!guestSlot && message.kind === 'welcome' && message.protocol === protocol && slots.includes(message.slot)) {
        clearTimeout(deadline);
        clearTimeout(entry.deadline);
        guestSlot = entry.slot = message.slot;
        doubles = message.doubles === true;
        entry.name = nameOf(message.name) || 'プレイヤー';
        saveFriend(entry.id, entry.name);
        mode = 'waiting';
        notify('参加しました。部屋を開いた人の試合開始を待っています。');
      } else if (message.kind === 'start' && guestSlot && !playing) {
        playing = true;
        mode = 'playing';
        notify('試合が始まりました。');
        callbacks.start('guest', doubles, guestSlot);
      } else if (playing) {
        callbacks.message(message, guestSlot, 'guest');
      }
    }

    function attach(connection) {
      const remote = connection.peer;
      const id = cleanCode(typeof remote === 'string' && remote.startsWith(peerPrefix)
        ? remote.slice(peerPrefix.length) : '');
      if (!id || connections.has(id) || (role === 'host' && (playing || connections.size >= (doubles ? 3 : 1)))) {
        connection.on('open', () => {
          try {
            connection.send({ kind: 'rejected', reason: '部屋が満員か、すでに試合が始まっています。' });
          } finally {
            setTimeout(() => connection.close(), 150);
          }
        });
        return;
      }

      const entry = { id, connection, slot: null, name: '' };
      connections.set(id, entry);
      entry.deadline = setTimeout(() => closeEntry(entry), connectTimeout);
      const greet = () => {
        if (role === 'guest') sendTo(entry, { kind: 'hello', protocol, name });
      };
      if (connection.open) greet();
      else connection.on('open', greet);
      connection.on('data', message => {
        if (connections.get(id) === entry) receive(entry, message);
      });
      connection.on('close', () => closeEntry(entry));
      connection.on('error', () => closeEntry(entry));
    }

    function start(value, requestedDoubles = false) {
      if (mode !== 'idle') return;
      const target = value === null ? null : cleanCode(value);
      if (value !== null && (!target || target === code)) {
        notify('相手の16桁のフレンドコードを入力してください。');
        return;
      }
      if (typeof Peer !== 'function') {
        notify('通信機能を読み込めませんでした。ページを再読み込みしてください。');
        return;
      }
      role = target === null ? 'host' : 'guest';
      doubles = requestedDoubles;
      mode = 'connecting';
      notify('通信サービスに接続しています…');

      let owner;
      try {
        owner = new Peer(peerPrefix + code, window.AERO_PEER_OPTIONS);
      } catch {
        stop('このブラウザで通信を開始できませんでした。');
        return;
      }
      peer = owner;
      setDeadline(owner);
      owner.on('connection', connection => {
        if (owner === peer && role === 'host') attach(connection);
        else connection.on('open', () => connection.close());
      });
      owner.on('open', () => {
        if (owner !== peer) return;
        if (role === 'host') {
          clearTimeout(deadline);
          mode = 'waiting';
          notify('対戦待機中です。リンクかコードを相手に共有してください。');
        } else {
          try {
            const connection = owner.connect(peerPrefix + target, { reliable: true, serialization: 'json' });
            if (connection) attach(connection);
          } catch {
            stop('このブラウザで対戦相手との通信を開始できませんでした。');
          }
        }
      });
      owner.on('error', error => {
        if (owner !== peer || playing) return;
        const note = error.type === 'peer-unavailable' ? '相手が対戦待機中になってから、もう一度接続してください。'
          : error.type === 'unavailable-id' ? 'このフレンドコードは別のタブで接続中です。'
            : '通信サービスに接続できませんでした。通信環境を確認してやり直してください。';
        stop(note);
      });
      owner.on('disconnected', () => {
        if (owner === peer && !playing) stop('通信サービスから切断されました。もう一度接続してください。');
      });
    }

    function begin() {
      if (role !== 'host' || playing || ![...connections.values()].some(entry => entry.slot)) return;
      playing = true;
      mode = 'playing';
      broadcast({ kind: 'start' });
      notify('試合が始まりました。');
      callbacks.start('host', doubles, 'player');
    }

    function send(message) {
      if (!playing) return;
      if (role === 'host') broadcast(message);
      else sendTo([...connections.values()][0], message);
    }

    return { start, begin, stop, send, get role() { return playing ? role : null; },
      get status() { return mode; },
      hasHuman(slot) { return [...connections.values()].some(entry => entry.slot === slot); },
    };
  }

  return { create, code, cleanCode, formatCode, invitation, setName, saveFriend, forget,
    get name() { return name; }, get friends() { return friends; } };
})();

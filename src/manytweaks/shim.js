// Runs ManyTweaks (by Zakii360, MIT) inside Orbit pages. Orbit fills in the words in double underscores below and puts the extension's scripts in place of the last one.
// The extension API calls ManyTweaks makes are answered here: settings live in Orbit (tweaks.json), pictures are fetched by Orbit.
(function () {
  try {
    if (window.top !== window || !/^https?:$/.test(location.protocol) || window.__mtOnce) return;
    Object.defineProperty(window, '__mtOnce', { value: 1 });
    var HOOK = __HOOK__, TOKEN = __TOKEN__, MSGKEY = __MSGKEY__, SLOT = __SLOT__;
    var ipcPost = window.ipc && window.ipc.postMessage ? window.ipc.postMessage.bind(window.ipc) : null;
    var cache = __CACHE__;
    // The settings embedded above are from when this tab was opened; ask Orbit for the newest. (A page whose security policy
    // forbids the request keeps the embedded copy, and Orbit's own updates still reach it.)
    try {
      var x = new XMLHttpRequest();
      x.open('GET', HOOK + '/mt/get', false);
      x.setRequestHeader('x-orbit-k', TOKEN);
      x.send();
      if (x.status === 200) { var j = JSON.parse(x.responseText); cache.mt = j.mt; cache.mt_detect = j.mt_detect; }
    } catch (e) {}
    var watchers = [], inbox = [];
    var __ns = { e: null, q: null, loaded: false };

    function toB64(blob) {
      return new Promise(function (res, rej) {
        var r = new FileReader();
        r.onload = function () { res(String(r.result).split(',')[1] || ''); };
        r.onerror = function () { rej(r.error); };
        r.readAsDataURL(blob);
      });
    }
    var chrome = {
      runtime: {
        id: 'orbit',
        sendMessage: function (m) {
          if (m && m.type === 'mt-fetch') {
            return fetch(HOOK + '/mt/fetch?u=' + encodeURIComponent(m.url) + '&r=' + encodeURIComponent(location.href), { headers: { 'x-orbit-k': TOKEN } })
              .then(function (res) {
                if (!res.ok) return res.text().then(function (t) { return { ok: false, error: t || 'could not download the picture' }; });
                var mime = res.headers.get('content-type') || 'image/png';
                return res.blob().then(toB64).then(function (d) { return { ok: true, mime: mime, data: d }; });
              })
              .catch(function () { return { ok: false, error: 'could not download the picture' }; });
          }
          return Promise.resolve({ ok: false }); // 'mt-css': ManyTweaks then styles the page itself
        },
        onMessage: { addListener: function (f) { inbox.push(f); } }
      },
      storage: {
        local: {
          get: function (keys) {
            var o = {};
            [].concat(keys).forEach(function (k) { if (cache[k] !== undefined && cache[k] !== null) o[k] = cache[k]; });
            return Promise.resolve(o);
          },
          set: function (o) {
            Object.keys(o).forEach(function (k) {
              if (k !== 'mt' && k !== 'mt_detect') return;
              cache[k] = o[k];
              if (ipcPost) ipcPost('mtset:' + MSGKEY + '\n' + JSON.stringify({ k: k, v: o[k] }));
            });
            return Promise.resolve();
          }
        },
        onChanged: { addListener: function (f) { watchers.push(f); } }
      }
    };
    // Orbit calls this when settings changed somewhere else (another tab, the settings page).
    Object.defineProperty(window, SLOT + 'm', {
      value: function (key, val) {
        cache[key] = val;
        var c = {}; c[key] = { newValue: val };
        watchers.forEach(function (f) { try { f(c, 'local'); } catch (e) {} });
      }
    });
    // The picture items on Orbit's right-click menu (inject.js) talk to ManyTweaks through two private events.
    window.addEventListener(SLOT + 'mtq', function (e) { if (e.detail) e.detail.on = true; });
    window.addEventListener(SLOT + 'mts', function (e) {
      var d = e.detail || {};
      inbox.forEach(function (f) { try { f({ type: 'save-image', src: String(d.src || ''), removeBg: !!d.removeBg }, { id: 'orbit' }, function () {}); } catch (x) {} });
    });
    __CODE__
  } catch (e) {}
})();

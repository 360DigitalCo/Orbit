/* Orbit offline stand-in for @supabase/supabase-js. Written for Orbit (AGPL-3.0).
   Every call succeeds with no data, so leaderboards, accounts and cloud saves are
   empty while offline and the games keep running. */
(function () {
  function reply() {
    var data = [];
    data.session = null; data.user = null; data.subscription = { unsubscribe: function () {} };
    return { data: data, error: { message: 'Offline', code: 'offline' }, count: 0, status: 0 };
  }
  function node() {
    var f = function () { return node(); };
    return new Proxy(f, {
      get: function (_t, k) {
        if (k === 'then') return function (ok) { return Promise.resolve(reply()).then(ok); };
        if (k === 'catch') return function () { return Promise.resolve(reply()); };
        if (k === 'finally') return function (fn) { try { fn(); } catch (e) {} return Promise.resolve(reply()); };
        if (k === Symbol.toPrimitive || k === 'toString') return function () { return ''; };
        return node();
      },
      apply: function () { return node(); }
    });
  }
  var client = { auth: node(), from: node, rpc: node, storage: node(), functions: node(),
    channel: function () { var c = node(); return c; }, removeChannel: function () { return Promise.resolve('ok'); },
    realtime: node() };
  window.supabase = { createClient: function () { return client; } };
})();

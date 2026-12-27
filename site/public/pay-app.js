// Our Android app shows this page while someone pays. It opens Cashfree's own window and tells the app how it ended.
(function () {
  var tell = function (m) { if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(m)); };
  var parts = location.hash.slice(1).split('/');
  if (!window.Cashfree || !parts[0] || !parts[1]) return tell({ type: 'failed' });
  window.Cashfree({ mode: parts[0] }).checkout({ paymentSessionId: decodeURIComponent(parts[1]), redirectTarget: '_modal' }).then(
    // Inside an app the bank's page opens in this same window, and Cashfree returns to our address at the end.
    function (r) { if (r.redirect) return; tell({ type: r.error ? 'closed' : 'done', message: r.error && r.error.message }); },
    function (e) { tell({ type: 'failed', message: String(e && e.message) }); });
})();

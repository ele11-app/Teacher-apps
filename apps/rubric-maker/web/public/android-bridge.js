// Loaded first by each app's index.html. Inside the Android app (window.AndroidBridge
// exists) it hands downloads (Excel, Word, PDF, PowerPoint, pictures) to the phone's
// Downloads folder and makes window.print() open Android's print screen, where
// "Save as PDF" is also offered. In a normal browser it does nothing.
(function () {
  if (!window.AndroidBridge) return;

  window.print = function () {
    window.AndroidBridge.print(document.title || 'Document');
  };

  var blobs = new Map();
  var createUrl = URL.createObjectURL.bind(URL);
  var revokeUrl = URL.revokeObjectURL.bind(URL);
  URL.createObjectURL = function (obj) {
    var url = createUrl(obj);
    if (obj instanceof Blob) blobs.set(url, obj);
    return url;
  };
  URL.revokeObjectURL = function (url) {
    setTimeout(function () { blobs.delete(url); revokeUrl(url); }, 60000);
  };
  function send(blob, name) {
    var reader = new FileReader();
    reader.onload = function () {
      var data = String(reader.result);
      window.AndroidBridge.saveFile(data.slice(data.indexOf(',') + 1), name || 'download', blob.type || '');
    };
    reader.onerror = function () { alert('Could not save the file.'); };
    reader.readAsDataURL(blob);
  }
  function handle(a) {
    var href = a && a.href;
    if (!href || !a.hasAttribute('download')) return false;
    var name = a.getAttribute('download');
    if (href.indexOf('blob:') === 0 && blobs.has(href)) { send(blobs.get(href), name); return true; }
    if (href.indexOf('blob:') === 0 || href.indexOf('data:') === 0) {
      fetch(href).then(function (r) { return r.blob(); }).then(function (b) { send(b, name); })
        .catch(function () { alert('Could not save the file.'); });
      return true;
    }
    return false;
  }
  var click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (handle(this)) return;
    return click.call(this);
  };
  var dispatch = EventTarget.prototype.dispatchEvent;
  HTMLAnchorElement.prototype.dispatchEvent = function (event) {
    if (event && event.type === 'click' && handle(this)) return false;
    return dispatch.call(this, event);
  };
  document.addEventListener('click', function (event) {
    var a = event.target && event.target.closest ? event.target.closest('a[download]') : null;
    if (a && handle(a)) event.preventDefault();
  }, true);
})();

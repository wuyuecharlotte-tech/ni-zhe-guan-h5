/* 旧版手机内核缺的几个方法，缺了页面会停在空白。只补用到的。 */
(function () {
  if (!Array.prototype.flat) {
    Object.defineProperty(Array.prototype, 'flat', {configurable: true, writable: true, value: function (depth) {
      var d = depth === undefined ? 1 : Number(depth) || 0;
      var out = [];
      (function walk(list, level) {
        for (var i = 0; i < list.length; i++) {
          if (!(i in list)) continue;
          if (Array.isArray(list[i]) && level > 0) walk(list[i], level - 1); else out.push(list[i]);
        }
      })(this, d);
      return out;
    }});
  }
  if (!Array.prototype.at) {
    Object.defineProperty(Array.prototype, 'at', {configurable: true, writable: true, value: function (n) {
      var i = Math.trunc(n) || 0; if (i < 0) i += this.length;
      return i < 0 || i >= this.length ? undefined : this[i];
    }});
  }
  if (!Object.fromEntries) {
    Object.fromEntries = function (pairs) { var o = {}; Array.from(pairs).forEach(function (p) { o[p[0]] = p[1]; }); return o; };
  }
  var protos = [window.Element && Element.prototype, window.Document && Document.prototype, window.DocumentFragment && DocumentFragment.prototype];
  protos.forEach(function (proto) {
    if (!proto) return;
    if (!proto.append) {
      proto.append = function () {
        for (var i = 0; i < arguments.length; i++) { var c = arguments[i]; this.appendChild(c instanceof Node ? c : document.createTextNode(String(c))); }
      };
    }
    if (!proto.replaceChildren) {
      proto.replaceChildren = function () {
        while (this.lastChild) this.removeChild(this.lastChild);
        this.append.apply(this, arguments);
      };
    }
  });
  if (window.Element && !Element.prototype.closest) {
    Element.prototype.closest = function (sel) {
      var el = this, match = Element.prototype.matches || Element.prototype.webkitMatchesSelector;
      while (el && el.nodeType === 1) { if (match.call(el, sel)) return el; el = el.parentElement; }
      return null;
    };
  }
})();

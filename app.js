(function () {
  'use strict';

  var VLANS = [
    { id: 666, label: 'Internet', cli: 'Internet', color: '#2563EB' },
    { id: 1341, label: 'Bolero', cli: 'Bolero', color: '#DB2777' },
    { id: 1342, label: 'Panels', cli: 'Panels', color: '#EA580C' },
    { id: 1343, label: 'AES3', cli: 'AES3', color: '#7C3AED' },
    { id: 1321, label: 'Control', cli: 'Control', color: '#0D9488' },
    { id: 1210, label: 'Motorola', cli: 'Motorola', color: '#16A34A' },
    { id: 1330, label: 'Dante Primary', cli: 'Dante-Primary', color: '#DC2626' },
    { id: 1331, label: 'Dante Secondary', cli: 'Dante-Secondary', color: '#475569' }
  ];
  var VLAN_IDS = VLANS.map(function (v) { return v.id; });
  function vlanById(id) { for (var i = 0; i < VLANS.length; i++) if (VLANS[i].id === id) return VLANS[i]; return null; }

  var STORE_KEY = 'cisco-vlan-generator-v1';

  function emptyAssign() { var a = []; for (var i = 0; i <= 48; i++) a.push(null); return a; }
  var defaults = {
    portCount: 48, prefix: 'Gi', member: '1', label: '',
    assign: emptyAssign(), brush: 1341,
    fromPort: 1, toPort: 12, rangeVlan: '1341',
    vlanDefs: true, description: false, portfast: false, noShut: false, writeMem: true
  };
  var state = load();

  function load() {
    var s = JSON.parse(JSON.stringify(defaults));
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return s;
      var o = JSON.parse(raw);
      if (o.portCount === 24 || o.portCount === 48) s.portCount = o.portCount;
      if (['Gi', 'Tw', 'Te'].indexOf(o.prefix) >= 0) s.prefix = o.prefix;
      if (/^[1-8]$/.test(String(o.member))) s.member = String(o.member);
      if (typeof o.label === 'string') s.label = o.label.slice(0, 60);
      if (Array.isArray(o.assign)) for (var p = 1; p <= 48; p++) s.assign[p] = VLAN_IDS.indexOf(o.assign[p]) >= 0 ? o.assign[p] : null;
      if (o.brush === 'clear' || VLAN_IDS.indexOf(o.brush) >= 0) s.brush = o.brush;
      if (o.rangeVlan === 'clear' || VLAN_IDS.indexOf(Number(o.rangeVlan)) >= 0) s.rangeVlan = String(o.rangeVlan);
      ['vlanDefs', 'description', 'portfast', 'noShut', 'writeMem'].forEach(function (k) { if (typeof o[k] === 'boolean') s[k] = o[k]; });
      var fp = Number(o.fromPort), tp = Number(o.toPort);
      if (fp >= 1 && fp <= s.portCount) s.fromPort = fp;
      if (tp >= 1 && tp <= s.portCount) s.toPort = tp;
    } catch (e) { /* ignore bad saved data */ }
    return s;
  }
  function save() { try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* storage unavailable */ } }

  // ---------- CLI generation ----------
  function groupBlocks(assign, count) {
    var out = [], p = 1;
    while (p <= count) {
      var v = assign[p];
      if (v === null || v === undefined) { p++; continue; }
      var q = p;
      while (q + 1 <= count && assign[q + 1] === v) q++;
      out.push({ start: p, end: q, vlan: v });
      p = q + 1;
    }
    return out;
  }
  function buildConfig(s) {
    var blocks = groupBlocks(s.assign, s.portCount);
    if (!blocks.length) return '';
    var lines = ['conf t'];
    if (s.vlanDefs) {
      VLANS.forEach(function (v) {
        if (blocks.some(function (b) { return b.vlan === v.id; })) lines.push('vlan ' + v.id, ' name ' + v.cli, ' exit');
      });
    }
    var pre = s.prefix.toLowerCase();
    blocks.forEach(function (b) {
      var v = vlanById(b.vlan);
      if (!v) return;
      lines.push(b.start === b.end
        ? 'interface ' + pre + s.member + '/0/' + b.start
        : 'interface range ' + pre + s.member + '/0/' + b.start + ' - ' + b.end);
      lines.push(' switchport mode access', ' switchport access vlan ' + v.id);
      if (s.description) lines.push(' description ' + v.cli);
      if (s.portfast) lines.push(' spanning-tree portfast');
      if (s.noShut) lines.push(' no shutdown');
      lines.push(' exit');
    });
    lines.push('end');
    if (s.writeMem) lines.push('write memory');
    return lines.join('\n') + '\n';
  }
  function fileNameFor(label) {
    var s = String(label || '').trim().replace(/\.txt$/i, '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '');
    return s ? s + '.txt' : 'cisco-9300-vlans.txt';
  }

  // ---------- DOM ----------
  var $ = function (id) { return document.getElementById(id); };
  var grid = $('grid'), pills = $('pills');

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }

  // static option lists
  var member = $('member');
  for (var m = 1; m <= 8; m++) { var o = el('option', '', String(m)); o.value = String(m); member.appendChild(o); }
  var rangeVlan = $('rangeVlan');
  VLANS.forEach(function (v) { var o = el('option', '', v.id + ' ' + v.label); o.value = String(v.id); rangeVlan.appendChild(o); });
  var rc = el('option', '', 'Clear (unassign)'); rc.value = 'clear'; rangeVlan.appendChild(rc);

  function fillPortSelect(sel, value) {
    sel.innerHTML = '';
    for (var p = 1; p <= state.portCount; p++) { var o = el('option', '', String(p)); o.value = String(p); sel.appendChild(o); }
    sel.value = String(Math.min(value, state.portCount));
  }

  // VLAN pills
  VLANS.forEach(function (v) {
    var b = el('button', 'pill');
    b.type = 'button'; b.dataset.vlan = String(v.id); b.style.setProperty('--c', v.color);
    b.appendChild(el('span', 'dot'));
    b.appendChild(el('span', 'vid', String(v.id)));
    b.appendChild(el('span', '', v.label));
    b.addEventListener('click', function () { state.brush = v.id; save(); renderBrush(); });
    pills.appendChild(b);
  });
  var clearPill = el('button', 'pill', 'Clear'); clearPill.type = 'button'; clearPill.dataset.vlan = 'clear';
  clearPill.addEventListener('click', function () { state.brush = 'clear'; save(); renderBrush(); });
  pills.appendChild(clearPill);

  function renderBrush() {
    Array.prototype.forEach.call(pills.children, function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.vlan === String(state.brush)));
    });
    var v = state.brush === 'clear' ? null : vlanById(state.brush);
    $('brushHint').textContent = v
      ? 'Active: VLAN ' + v.id + ' ' + v.label + '. Tap ports to put them on it; tap again to clear.'
      : 'Active: Clear. Tap ports to unassign them.';
  }

  function renderSeg(id, value) {
    Array.prototype.forEach.call($(id).children, function (b) { b.setAttribute('aria-pressed', String(b.dataset.value === String(value))); });
  }
  Array.prototype.forEach.call($('portCount').children, function (b) {
    b.addEventListener('click', function () {
      state.portCount = Number(b.dataset.value);
      state.fromPort = Math.min(state.fromPort, state.portCount);
      state.toPort = Math.min(state.toPort, state.portCount);
      save(); render();
    });
  });
  Array.prototype.forEach.call($('prefix').children, function (b) {
    b.addEventListener('click', function () { state.prefix = b.dataset.value; save(); render(); });
  });
  member.addEventListener('change', function () { state.member = member.value; save(); render(); });
  $('label').addEventListener('input', function () { state.label = $('label').value; save(); renderConfig(); renderNaming(); });

  function tapPort(p) {
    if (state.brush === 'clear') state.assign[p] = null;
    else state.assign[p] = state.assign[p] === state.brush ? null : state.brush;
    save(); renderPorts(); renderConfig();
  }

  function renderPorts() {
    if (grid.children.length !== state.portCount) {
      grid.innerHTML = '';
      for (var p = 1; p <= state.portCount; p++) {
        (function (p) {
          var b = el('button', 'port');
          b.type = 'button'; b.dataset.port = String(p);
          b.appendChild(el('span', 'n', String(p)));
          b.appendChild(el('span', 'v', '–'));
          b.addEventListener('click', function () { tapPort(p); });
          grid.appendChild(b);
        })(p);
      }
    }
    var total = 0;
    for (var q = 1; q <= state.portCount; q++) {
      var b = grid.children[q - 1];
      var v = vlanById(state.assign[q]);
      if (v) {
        total++;
        b.classList.add('set'); b.style.setProperty('--c', v.color);
        b.lastChild.textContent = String(v.id);
        b.setAttribute('aria-label', 'Port ' + q + ', VLAN ' + v.id + ' ' + v.label);
      } else {
        b.classList.remove('set'); b.style.removeProperty('--c');
        b.lastChild.textContent = '–';
        b.setAttribute('aria-label', 'Port ' + q + ', unassigned');
      }
    }
    $('assignedCount').textContent = total + ' of ' + state.portCount + ' ports assigned';
    $('clearAll').disabled = total === 0;
  }

  $('clearAll').addEventListener('click', function () { state.assign = emptyAssign(); save(); renderPorts(); renderConfig(); toast('All ports cleared'); });

  $('fromPort').addEventListener('change', function () { state.fromPort = Number($('fromPort').value); save(); });
  $('toPort').addEventListener('change', function () { state.toPort = Number($('toPort').value); save(); });
  rangeVlan.addEventListener('change', function () { state.rangeVlan = rangeVlan.value; save(); });
  $('applyRange').addEventListener('click', function () {
    var a = Number($('fromPort').value), b = Number($('toPort').value);
    if (a > b) { var t = a; a = b; b = t; }
    for (var p = a; p <= Math.min(b, state.portCount); p++) state.assign[p] = state.rangeVlan === 'clear' ? null : Number(state.rangeVlan);
    save(); renderPorts(); renderConfig();
    var v = vlanById(Number(state.rangeVlan));
    toast('Ports ' + a + '–' + b + (v ? ' → VLAN ' + v.id : ' cleared'));
  });

  var OPTS = { optVlanDefs: 'vlanDefs', optDescription: 'description', optPortfast: 'portfast', optNoShut: 'noShut', optWriteMem: 'writeMem' };
  Object.keys(OPTS).forEach(function (id) {
    $(id).addEventListener('change', function () { state[OPTS[id]] = $(id).checked; save(); renderConfig(); });
  });

  function renderNaming() {
    var pre = state.prefix + state.member + '/0/';
    $('naming').textContent = 'Ports are named ' + pre + '1 to ' + pre + state.portCount + '. Download file: ' + fileNameFor(state.label);
  }

  var currentConfig = '';
  function renderConfig() {
    currentConfig = buildConfig(state);
    var card = $('configCard');
    if (!currentConfig) { card.hidden = true; return; }
    card.hidden = false;
    $('config').textContent = currentConfig.replace(/\n$/, '');
    var summary = $('summary'); summary.innerHTML = '';
    VLANS.forEach(function (v) {
      var n = 0;
      for (var p = 1; p <= state.portCount; p++) if (state.assign[p] === v.id) n++;
      if (!n) return;
      var c = el('span', 'chip'); c.style.setProperty('--c', v.color);
      c.appendChild(el('span', 'dot'));
      c.appendChild(el('b', '', String(v.id)));
      c.appendChild(document.createTextNode(' ' + v.label + ' · ' + n + (n === 1 ? ' port' : ' ports')));
      summary.appendChild(c);
    });
    var blocks = groupBlocks(state.assign, state.portCount).length;
    $('fileInfo').textContent = fileNameFor(state.label) + ' · ' + blocks + (blocks === 1 ? ' interface block' : ' interface blocks');
    updateShare();
  }

  function render() {
    renderSeg('portCount', state.portCount);
    renderSeg('prefix', state.prefix);
    member.value = state.member;
    if ($('label').value !== state.label) $('label').value = state.label;
    fillPortSelect($('fromPort'), state.fromPort);
    fillPortSelect($('toPort'), state.toPort);
    rangeVlan.value = state.rangeVlan;
    Object.keys(OPTS).forEach(function (id) { $(id).checked = state[OPTS[id]]; });
    renderNaming(); renderBrush(); renderPorts(); renderConfig();
  }

  // ---------- toast ----------
  var toastTimer;
  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove('show'); }, 1800);
  }

  // ---------- copy ----------
  function fallbackCopy(value) {
    try {
      var ta = document.createElement('textarea');
      ta.value = value; ta.setAttribute('readonly', '');
      ta.style.position = 'fixed'; ta.style.top = '0'; ta.style.left = '0'; ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus(); ta.select(); ta.setSelectionRange(0, value.length);
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }
  var copyTimer;
  function copied(ok) {
    var b = $('copyBtn');
    if (!ok) { toast('Copy failed. Press and hold the config to copy it.'); return; }
    b.textContent = 'Copied'; b.classList.add('done'); toast('Config copied');
    clearTimeout(copyTimer);
    copyTimer = setTimeout(function () { b.textContent = 'Copy config'; b.classList.remove('done'); }, 1800);
  }
  $('copyBtn').addEventListener('click', function () {
    var value = currentConfig;
    if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext) {
      navigator.clipboard.writeText(value).then(function () { copied(true); }, function () { copied(fallbackCopy(value)); });
    } else copied(fallbackCopy(value));
  });

  // ---------- download & share ----------
  function makeFile() { return new File([currentConfig], fileNameFor(state.label), { type: 'text/plain' }); }
  $('downloadBtn').addEventListener('click', function () {
    try {
      var blob = new Blob([currentConfig], { type: 'text/plain;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = fileNameFor(state.label); a.style.display = 'none';
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      $('dlNote').hidden = true;
    } catch (e) { $('dlNote').hidden = false; }
  });
  function canShareFiles() {
    try { return !!(navigator.share && navigator.canShare && typeof File === 'function' && navigator.canShare({ files: [makeFile()] })); }
    catch (e) { return false; }
  }
  function updateShare() { $('shareBtn').hidden = !canShareFiles(); }
  $('shareBtn').addEventListener('click', function () {
    var file = makeFile();
    navigator.share({ files: [file], title: file.name }).catch(function (e) {
      if (e && e.name !== 'AbortError') toast('Sharing failed. Use Download .txt or Copy config.');
    });
  });

  render();

  if ('serviceWorker' in navigator) addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
})();

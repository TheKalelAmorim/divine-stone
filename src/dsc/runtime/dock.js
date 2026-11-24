// iPhone bottom dock: one slim bar above the tools that you can swipe.
//
//   swipe down (or tap the handle)   tools fold away -> just the slim bar; most canvas
//   swipe up                         tools come back; swipe up again opens Pieces & details
//   bar shows                        current tool · pieces count · total sq ft · Details
//
// The choice is remembered on this device. Hidden on iPad (CSS), which has room for both.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var main = document.querySelector('main'), tools = document.querySelector('.toolStack');
  var aside = document.querySelector('aside'), toggle = $('asideToggle');
  var KEY = 'dsc-dock-min';

  var dock = document.createElement('div');
  dock.id = 'dock';
  dock.innerHTML =
    '<button type="button" id="dockHandle" aria-label="Hide tools"><span></span></button>' +
    '<button type="button" id="dockTool"></button>' +
    '<span id="dockSum"></span>' +
    '<button type="button" id="dockDetails">Details</button>';
  main.insertBefore(dock, tools);

  function isMin() { return document.body.classList.contains('dock-min'); }
  function setMin(on) {
    document.body.classList.toggle('dock-min', on);
    $('dockHandle').setAttribute('aria-label', on ? 'Show tools' : 'Hide tools');
    try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (_) {}
    sync(); resize();
  }
  function openDetails() { if (aside.classList.contains('collapsed')) toggle.onclick(); }

  function sync() {
    var on = document.querySelector('.toolStack .toolbar:first-child button.on');
    $('dockTool').textContent = (on ? on.textContent : 'Tools') + (isMin() ? '  ⌃' : '  ⌄');
    var sf = S.pieces.reduce(function (t, pc) { return t + areaSqIn(pc.pts) / 144; }, 0);
    var n = S.pieces.length;
    $('dockSum').textContent = n ? n + (n === 1 ? ' piece · ' : ' pieces · ') + sf.toFixed(1) + ' sq ft' : 'No pieces yet';
  }

  $('dockHandle').onclick = function () { setMin(!isMin()); };
  $('dockTool').onclick = function () { setMin(!isMin()); };
  $('dockDetails').onclick = openDetails;

  // Vertical swipes on the dock or the tool rows (sideways swipes still scroll the tools).
  var start = null;
  [dock, tools].forEach(function (el) {
    el.addEventListener('touchstart', function (e) { var t = e.touches[0]; start = { x: t.clientX, y: t.clientY }; }, { passive: true });
    el.addEventListener('touchend', function (e) {
      if (!start) return;
      var t = e.changedTouches[0], dx = t.clientX - start.x, dy = t.clientY - start.y; start = null;
      // A plain tap on a dock button: act on it right here (a swipe just before can
      // leave the browser skipping the follow-up click). preventDefault stops a double fire.
      var btn = el === dock && e.target.closest && e.target.closest('button');
      if (btn && Math.abs(dx) < 10 && Math.abs(dy) < 10) { e.preventDefault(); btn.click(); return; }
      if (Math.abs(dy) < 28 || Math.abs(dy) < Math.abs(dx) * 1.5) return;
      if (dy > 0) setMin(true);
      else if (isMin()) setMin(false);
      else openDetails();
    }, { passive: false });
  });

  var prevDraw = draw;
  draw = function () { prevDraw.apply(this, arguments); sync(); };
  document.querySelectorAll('.toolStack .toolbar:first-child button').forEach(function (b) { b.addEventListener('click', function () { setTimeout(sync, 0); }); });

  var saved = null; try { saved = localStorage.getItem(KEY); } catch (_) {}
  setMin(saved === '1');
})();

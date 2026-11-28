// Procedural poster art for the landing page (no external images needed).
(function () {
  var POSTERS = [
    { t: 'Midnight Run',    a: '#e50914', b: '#14060a', c: '#ff7a45', k: 0 },
    { t: 'Golden Hour',     a: '#b8861b', b: '#17110a', c: '#ffd36b', k: 1 },
    { t: 'The Last Signal', a: '#2c3f9a', b: '#080a18', c: '#7fa2ff', k: 3 },
    { t: 'Neon District',   a: '#a1157a', b: '#10061a', c: '#ff4fd0', k: 5 },
    { t: 'Afterglow',       a: '#d4430f', b: '#150805', c: '#ffb24a', k: 0 },
    { t: 'Red Harbor',      a: '#8c0a14', b: '#0b0507', c: '#ff3b47', k: 2 },
    { t: 'Parallel',        a: '#0f7a73', b: '#05100f', c: '#6ef0e0', k: 4 },
    { t: 'Wildfire',        a: '#e8590c', b: '#120704', c: '#ffd166', k: 1 },
    { t: 'Static',          a: '#3d3d46', b: '#09090b', c: '#d8d8e0', k: 2 },
    { t: 'Echo Park',       a: '#5a2ca0', b: '#0b0616', c: '#b794ff', k: 3 },
    { t: 'Nightshift',      a: '#14507a', b: '#050b12', c: '#5cc8ff', k: 5 },
    { t: 'Orbit',           a: '#c2185b', b: '#12050b', c: '#ff8fb3', k: 4 }
  ];

  function el(p) {
    var d = document.createElement('div');
    d.className = 'pst art' + p.k;
    d.style.cssText = '--a:' + p.a + ';--b:' + p.b + ';--c:' + p.c;
    d.innerHTML = '<span class="pst-t">' + p.t + '</span>';
    return d;
  }

  var wall = document.getElementById('posterWall');
  if (wall) {
    var inner = document.createElement('div');
    for (var i = 0; i < 72; i++) inner.appendChild(el(POSTERS[(i * 5 + (i >> 2)) % POSTERS.length]));
    wall.appendChild(inner);
  }

})();

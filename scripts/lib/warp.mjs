// Géoréférencement des tracés du plan officiel (coordonnées image normalisées)
// grâce à la triangulation fournie par Lumiplan (points de calage image <-> GPS).
export function makeWarp(tri, aspect) {
  const P = tri.points.map((p) => ({ x: p.x * aspect, y: p.y, lng: p.lng, lat: p.lat }));
  const T = tri.triangles.map(([a, b, c]) => {
    const A = P[a], B = P[b], C = P[c];
    return { A, B, C, cx: (A.x + B.x + C.x) / 3, cy: (A.y + B.y + C.y) / 3 };
  });
  function bary(t, x, y) {
    const { A, B, C } = t;
    const det = (B.y - C.y) * (A.x - C.x) + (C.x - B.x) * (A.y - C.y);
    if (Math.abs(det) < 1e-15) return null;
    const l1 = ((B.y - C.y) * (x - C.x) + (C.x - B.x) * (y - C.y)) / det;
    const l2 = ((C.y - A.y) * (x - C.x) + (A.x - C.x) * (y - C.y)) / det;
    return [l1, l2, 1 - l1 - l2];
  }
  return function warp(xn, yn) {
    const x = xn * aspect, y = yn;
    let best = null, bestScore = Infinity;
    for (const t of T) {
      const l = bary(t, x, y); if (!l) continue;
      const outside = -Math.min(0, l[0]) - Math.min(0, l[1]) - Math.min(0, l[2]);
      if (outside === 0) { best = { t, l }; bestScore = 0; break; }
      if (outside < bestScore) { bestScore = outside; best = { t, l }; }
    }
    const { t, l } = best;
    return { lng: l[0] * t.A.lng + l[1] * t.B.lng + l[2] * t.C.lng, lat: l[0] * t.A.lat + l[1] * t.B.lat + l[2] * t.C.lat, extrapolated: bestScore > 0 };
  };
}

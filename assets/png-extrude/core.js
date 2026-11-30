import { ShapeUtils, Vector2 } from '../lib/three.module.js';

export const PRESETS = {
    stage: {
        label: 'Stage Piece / Backdrop',
        summary: 'Textured · Sharp silhouette (Smooth 0.8 px)',
        mode: 'height',
        height: 4.0,
        size: 4.0,
        depthMm: 50,
        textured: true,
        smooth: 0.8,
        simplify: 0.0004,
        minArea: 40,
        stackLayers: false
    },
    logo: {
        label: 'Logo / Signage',
        summary: 'Textured · Crisp corners (Smooth 0.8 px)',
        mode: 'height',
        height: 1.5,
        size: 1.5,
        depthMm: 20,
        textured: true,
        smooth: 0.8,
        simplify: 0.0004,
        minArea: 40,
        stackLayers: false
    },
    mascot: {
        label: 'Mascot / Character',
        summary: 'Textured · Smooth organic curves (Smooth 1.5 px)',
        mode: 'height',
        height: 2.0,
        size: 2.0,
        depthMm: 20,
        textured: true,
        smooth: 1.5,
        simplify: 0.0004,
        minArea: 40,
        stackLayers: false
    },
    text: {
        label: 'Solid Text / Plain Cutout',
        summary: 'Untextured solid plate · Clean edges',
        mode: 'height',
        height: 1.0,
        size: 1.0,
        depthMm: 12,
        textured: false,
        smooth: 0.8,
        simplify: 0.0008,
        minArea: 40,
        stackLayers: false
    },
    layers: {
        label: 'Multi-Layer Set (Same Canvas)',
        summary: 'Textured · Locked to Canvas Size so layers align at (0,0)',
        mode: 'size',
        height: 4.0,
        size: 4.0,
        depthMm: 20,
        textured: true,
        smooth: 0.8,
        simplify: 0.0004,
        minArea: 40,
        stackLayers: true
    }
};

function reflect101(i, n) {
    if (n <= 1) return 0;
    while (i < 0 || i >= n) {
        if (i < 0) i = -i;
        if (i >= n) i = 2 * n - 2 - i;
    }
    return i;
}

export function blurAlpha(alphaU8, w, h, smooth) {
    const total = w * h;
    const src = new Float32Array(total);
    for (let i = 0; i < total; i++) src[i] = alphaU8[i] / 255.0;

    if (!(smooth > 0)) return src;

    const k = Math.max(3, Math.floor(smooth * 4) | 1);
    const r = (k - 1) >> 1;
    const kernel = new Float32Array(k);
    let sum = 0;
    const inv2s2 = 1.0 / (2.0 * smooth * smooth);
    for (let d = -r; d <= r; d++) {
        const val = Math.exp(-(d * d) * inv2s2);
        kernel[d + r] = val;
        sum += val;
    }
    for (let i = 0; i < k; i++) kernel[i] /= sum;

    const tmp = new Float32Array(total);
    const xIdx = new Int32Array(w + 2 * r);
    for (let x = -r; x < w + r; x++) xIdx[x + r] = reflect101(x, w);

    for (let y = 0; y < h; y++) {
        const rowOff = y * w;
        for (let x = 0; x < w; x++) {
            let acc = 0;
            for (let d = -r; d <= r; d++) {
                acc += src[rowOff + xIdx[x + d + r]] * kernel[d + r];
            }
            tmp[rowOff + x] = acc;
        }
    }

    const dst = new Float32Array(total);
    for (let y = 0; y < h; y++) {
        const dstOff = y * w;
        for (let d = -r; d <= r; d++) {
            const sy = reflect101(y + d, h) * w;
            const kw = kernel[d + r];
            for (let x = 0; x < w; x++) {
                dst[dstOff + x] += tmp[sy + x] * kw;
            }
        }
    }
    return dst;
}

export function analyzeAlphaDiagnostics(alphaU8, w, h) {
    const total = w * h;
    let opaque = 0;
    let soft = 0;
    let nonZero = 0;
    for (let i = 0; i < total; i++) {
        const a = alphaU8[i];
        if (a > 0) nonZero++;
        if (a >= 128) opaque++;
        if (a >= 38 && a <= 216) soft++;
    }
    const c0 = alphaU8[0];
    const c1 = alphaU8[w - 1];
    const c2 = alphaU8[(h - 1) * w];
    const c3 = alphaU8[total - 1];
    const cornersOpaque = c0 > 240 && c1 > 240 && c2 > 240 && c3 > 240;

    return {
        emptyAlpha: opaque === 0,
        opaqueBackground: total > 0 && (opaque / total > 0.985) && cornersOpaque,
        lowResolution: Math.max(w, h) < 1000,
        softEdgeRatio: nonZero > 0 ? soft / nonZero : 0
    };
}

function signedArea2D(pts) {
    let a = 0;
    const n = pts.length;
    for (let i = 0, j = n - 1; i < n; j = i++) {
        a += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
    }
    return a * 0.5;
}

function pointInRing(pt, ring) {
    const x = pt[0], y = pt[1];
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const xi = ring[i][0], yi = ring[i][1];
        const xj = ring[j][0], yj = ring[j][1];
        const intersect = ((yi > y) !== (yj > y)) &&
            (x < ((xj - xi) * (y - yi)) / (yj - yi) + xi);
        if (intersect) inside = !inside;
    }
    return inside;
}

function ringBBox(ring) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < ring.length; i++) {
        const x = ring[i][0], y = ring[i][1];
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
    }
    return { minX, minY, maxX, maxY };
}

function distToSegmentSq(p, a, b) {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) {
        const px = p[0] - a[0], py = p[1] - a[1];
        return px * px + py * py;
    }
    let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const qx = a[0] + t * dx - p[0];
    const qy = a[1] + t * dy - p[1];
    return qx * qx + qy * qy;
}

function rdpOpen(pts, start, end, epsSq, keep) {
    if (end <= start + 1) return;
    let maxDistSq = -1;
    let maxIdx = -1;
    const a = pts[start];
    const b = pts[end];
    for (let i = start + 1; i < end; i++) {
        const dSq = distToSegmentSq(pts[i], a, b);
        if (dSq > maxDistSq) {
            maxDistSq = dSq;
            maxIdx = i;
        }
    }
    if (maxDistSq > epsSq && maxIdx !== -1) {
        keep[maxIdx] = 1;
        rdpOpen(pts, start, maxIdx, epsSq, keep);
        rdpOpen(pts, maxIdx, end, epsSq, keep);
    }
}

function segmentsProperlyIntersect(a, b, c, d) {
    const o1 = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const o2 = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]);
    if ((o1 > 0 && o2 > 0) || (o1 < 0 && o2 < 0)) return false;
    const o3 = (d[0] - c[0]) * (a[1] - c[1]) - (d[1] - c[1]) * (a[0] - c[0]);
    const o4 = (d[0] - c[0]) * (b[1] - c[1]) - (d[1] - c[1]) * (b[0] - c[0]);
    if ((o3 > 0 && o4 > 0) || (o3 < 0 && o4 < 0)) return false;
    return Math.abs(o1) > 1e-11 || Math.abs(o2) > 1e-11 || Math.abs(o3) > 1e-11 || Math.abs(o4) > 1e-11;
}

function hasSelfIntersection(ring) {
    const n = ring.length;
    if (n <= 3) return false;
    for (let i = 0; i < n; i++) {
        const a = ring[i];
        const b = ring[(i + 1) % n];
        for (let j = i + 2; j < n; j++) {
            if (i === 0 && j === n - 1) continue;
            const c = ring[j];
            const d = ring[(j + 1) % n];
            if (segmentsProperlyIntersect(a, b, c, d)) return true;
        }
    }
    return false;
}

function simplifyClosedRing(ring, tol) {
    const n = ring.length;
    if (n <= 4 || !(tol > 0)) return ring;

    // Pick two anchor points: extreme min-(x+y) and farthest point from it
    let i0 = 0;
    let minSum = Infinity;
    for (let i = 0; i < n; i++) {
        const s = ring[i][0] + ring[i][1];
        if (s < minSum) { minSum = s; i0 = i; }
    }
    let i1 = (i0 + (n >> 1)) % n;
    let maxDSq = -1;
    for (let i = 0; i < n; i++) {
        const dx = ring[i][0] - ring[i0][0];
        const dy = ring[i][1] - ring[i0][1];
        const dSq = dx * dx + dy * dy;
        if (dSq > maxDSq) { maxDSq = dSq; i1 = i; }
    }
    if (i0 === i1) return ring;

    // Reorder so i0 is index 0
    const ordered = new Array(n + 1);
    for (let k = 0; k <= n; k++) ordered[k] = ring[(i0 + k) % n];
    const splitIdx = (i1 - i0 + n) % n;

    let curTol = tol;
    for (let attempt = 0; attempt < 5; attempt++) {
        const keep = new Uint8Array(n + 1);
        keep[0] = 1;
        keep[splitIdx] = 1;
        keep[n] = 1;
        const epsSq = curTol * curTol;
        rdpOpen(ordered, 0, splitIdx, epsSq, keep);
        rdpOpen(ordered, splitIdx, n, epsSq, keep);

        const out = [];
        for (let k = 0; k < n; k++) {
            if (keep[k]) out.push(ordered[k]);
        }
        if (out.length >= 3 && !hasSelfIntersection(out)) {
            return out;
        }
        curTol *= 0.5;
    }
    return ring;
}

// Marching Squares on 1-pixel zero-padded field so border-touching shapes always close
export function extractMarchingContours(field, w, h) {
    const gw = w + 2;
    const gh = h + 2;
    const H_COUNT = gh * gw;

    const valAt = (gx, gy) => {
        if (gx <= 0 || gy <= 0 || gx > w || gy > h) return 0.0;
        return field[(gy - 1) * w + (gx - 1)];
    };

    const edgeCoordX = new Map();
    const edgeCoordY = new Map();
    const nextEdge = new Map();

    const hEdge = (cx, cy, vL, vR) => {
        const id = cy * gw + cx;
        if (!edgeCoordX.has(id)) {
            let t = (0.5 - vL) / (vR - vL);
            if (t < 0.001) t = 0.001;
            else if (t > 0.999) t = 0.999;
            edgeCoordX.set(id, Math.max(0, Math.min(w, cx - 0.5 + t)));
            edgeCoordY.set(id, Math.max(0, Math.min(h, cy - 0.5)));
        }
        return id;
    };

    const vEdge = (cx, cy, vT, vB) => {
        const id = H_COUNT + cy * gw + cx;
        if (!edgeCoordX.has(id)) {
            let t = (0.5 - vT) / (vB - vT);
            if (t < 0.001) t = 0.001;
            else if (t > 0.999) t = 0.999;
            edgeCoordX.set(id, Math.max(0, Math.min(w, cx - 0.5)));
            edgeCoordY.set(id, Math.max(0, Math.min(h, cy - 0.5 + t)));
        }
        return id;
    };

    for (let cy = 0; cy < gh - 1; cy++) {
        for (let cx = 0; cx < gw - 1; cx++) {
            const vTL = valAt(cx, cy);
            const vTR = valAt(cx + 1, cy);
            const vBR = valAt(cx + 1, cy + 1);
            const vBL = valAt(cx, cy + 1);

            const mask =
                ((vTL > 0.5) ? 8 : 0) |
                ((vTR > 0.5) ? 4 : 0) |
                ((vBR > 0.5) ? 2 : 0) |
                ((vBL > 0.5) ? 1 : 0);

            if (mask === 0 || mask === 15) continue;

            const top = () => hEdge(cx, cy, vTL, vTR);
            const bottom = () => hEdge(cx, cy + 1, vBL, vBR);
            const left = () => vEdge(cx, cy, vTL, vBL);
            const right = () => vEdge(cx + 1, cy, vTR, vBR);

            switch (mask) {
                case 1: nextEdge.set(left(), bottom()); break;
                case 2: nextEdge.set(bottom(), right()); break;
                case 3: nextEdge.set(left(), right()); break;
                case 4: nextEdge.set(right(), top()); break;
                case 5: {
                    const centerConn = (vTL + vTR + vBR + vBL) * 0.25 > 0.5;
                    if (centerConn) {
                        nextEdge.set(left(), top());
                        nextEdge.set(right(), bottom());
                    } else {
                        nextEdge.set(right(), top());
                        nextEdge.set(left(), bottom());
                    }
                    break;
                }
                case 6: nextEdge.set(bottom(), top()); break;
                case 7: nextEdge.set(left(), top()); break;
                case 8: nextEdge.set(top(), left()); break;
                case 9: nextEdge.set(top(), bottom()); break;
                case 10: {
                    const centerConn = (vTL + vTR + vBR + vBL) * 0.25 > 0.5;
                    if (centerConn) {
                        nextEdge.set(top(), right());
                        nextEdge.set(bottom(), left());
                    } else {
                        nextEdge.set(top(), left());
                        nextEdge.set(bottom(), right());
                    }
                    break;
                }
                case 11: nextEdge.set(top(), right()); break;
                case 12: nextEdge.set(right(), left()); break;
                case 13: nextEdge.set(right(), bottom()); break;
                case 14: nextEdge.set(bottom(), left()); break;
            }
        }
    }

    const visited = new Set();
    const contours = [];
    for (const startId of nextEdge.keys()) {
        if (visited.has(startId)) continue;
        const ring = [];
        let cur = startId;
        while (cur !== undefined && !visited.has(cur)) {
            visited.add(cur);
            ring.push([edgeCoordX.get(cur), edgeCoordY.get(cur)]);
            cur = nextEdge.get(cur);
        }
        if (ring.length >= 3) contours.push(ring);
    }
    return contours;
}

export function traceSilhouette(alphaU8, w, h, options = {}) {
    const smooth = options.smooth !== undefined ? Number(options.smooth) : 1.5;
    const simplify = options.simplify !== undefined ? Number(options.simplify) : 0.0008;
    const minArea = options.minArea !== undefined ? Number(options.minArea) : 40;

    const diagnostics = analyzeAlphaDiagnostics(alphaU8, w, h);
    const blurred = blurAlpha(alphaU8, w, h, smooth);
    const rawRings = extractMarchingContours(blurred, w, h);

    const longest = Math.max(w, h);
    const simplifyPx = Math.max(0.05, simplify * longest);

    let droppedCount = 0;
    const kept = [];
    for (let i = 0; i < rawRings.length; i++) {
        const rawArea = Math.abs(signedArea2D(rawRings[i]));
        if (rawArea < minArea) {
            droppedCount++;
            continue;
        }
        let ring = simplifyClosedRing(rawRings[i], simplifyPx);
        // Clean redundant near-collinear vertices (matches clean_tol=0.05 in prepare_parts)
        ring = simplifyClosedRing(ring, 0.05);
        const area = Math.abs(signedArea2D(ring));
        if (ring.length < 3 || area < Math.min(1.0, minArea * 0.25)) {
            droppedCount++;
            continue;
        }
        kept.push({
            imgRing: ring,
            absArea: area,
            bbox: ringBBox(ring),
            parent: -1,
            depth: 0,
            holes: []
        });
    }

    // Sort largest area first to build exact containment tree
    kept.sort((a, b) => b.absArea - a.absArea);

    for (let i = 0; i < kept.length; i++) {
        const child = kept[i];
        const testPt = child.imgRing[0];
        let bestParent = -1;
        for (let j = i - 1; j >= 0; j--) {
            const cand = kept[j];
            if (
                testPt[0] >= cand.bbox.minX && testPt[0] <= cand.bbox.maxX &&
                testPt[1] >= cand.bbox.minY && testPt[1] <= cand.bbox.maxY &&
                pointInRing(testPt, cand.imgRing)
            ) {
                bestParent = j;
                break; // first match going backwards is smallest area container
            }
        }
        child.parent = bestParent;
        child.depth = bestParent === -1 ? 0 : kept[bestParent].depth + 1;
        if (child.depth % 2 === 1 && bestParent !== -1) {
            kept[bestParent].holes.push(child);
        }
    }

    // Build parts in Y-up space (x = x_img, y = -y_img), exterior CCW (>0), holes CW (<0)
    const parts = [];
    const imageContours = []; // for 2D canvas overlay preview
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    let totalHoles = 0;

    for (let i = 0; i < kept.length; i++) {
        const item = kept[i];
        if (item.depth % 2 !== 0) continue; // holes are attached to their parent exterior

        const b = item.bbox;
        if (b.minX < minX) minX = b.minX;
        if (b.maxX > maxX) maxX = b.maxX;
        if (b.minY < minY) minY = b.minY;
        if (b.maxY > maxY) maxY = b.maxY;

        let ext = item.imgRing.map(p => [p[0], -p[1]]);
        if (signedArea2D(ext) < 0) ext.reverse(); // ensure CCW in Y-up

        const holeRings = [];
        const imgHoles = [];
        for (const hItem of item.holes) {
            let hr = hItem.imgRing.map(p => [p[0], -p[1]]);
            if (signedArea2D(hr) > 0) hr.reverse(); // ensure CW in Y-up
            holeRings.push(hr);
            imgHoles.push(hItem.imgRing);
            totalHoles++;
        }

        parts.push({ exterior: ext, holes: holeRings });
        imageContours.push({ exterior: item.imgRing, holes: imgHoles });
    }

    const artBBox = parts.length > 0
        ? { minX, minY, maxX, maxY, widthPx: maxX - minX, heightPx: maxY - minY }
        : { minX: 0, minY: 0, maxX: 0, maxY: 0, widthPx: 0, heightPx: 0 };

    return {
        w,
        h,
        parts,
        imageContours,
        artBBox,
        totalHoles,
        droppedCount,
        diagnostics
    };
}

function orient2d(a, b, c) {
    return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

// Upgrade Earcut triangulation to Constrained Delaunay via Lawson edge flipping
function refineConstrainedDelaunay(pts, tris, ringRanges) {
    const numPts = pts.length;
    const numTris = tris.length;
    if (numTris <= 1) return tris;

    const edgeKey = (u, v) => (u < v ? u * numPts + v : v * numPts + u);
    const constrained = new Set();
    for (const [off, len] of ringRanges) {
        for (let i = 0; i < len; i++) {
            constrained.add(edgeKey(off + i, off + ((i + 1) % len)));
        }
    }

    // Half-edge map: directed key u * numPts + v -> (triIdx * 3 + localEdgeIdx)
    const halfEdge = new Map();
    const setTriEdges = (ti) => {
        const t = tris[ti];
        halfEdge.set(t[0] * numPts + t[1], ti * 3 + 0);
        halfEdge.set(t[1] * numPts + t[2], ti * 3 + 1);
        halfEdge.set(t[2] * numPts + t[0], ti * 3 + 2);
    };
    const clearTriEdges = (ti) => {
        const t = tris[ti];
        halfEdge.delete(t[0] * numPts + t[1]);
        halfEdge.delete(t[1] * numPts + t[2]);
        halfEdge.delete(t[2] * numPts + t[0]);
    };

    for (let ti = 0; ti < numTris; ti++) setTriEdges(ti);

    const queue = [];
    const inQueue = new Set();
    const enqueue = (u, v) => {
        const k = edgeKey(u, v);
        if (constrained.has(k) || inQueue.has(k)) return;
        inQueue.add(k);
        queue.push([u, v, k]);
    };

    for (let ti = 0; ti < numTris; ti++) {
        const t = tris[ti];
        enqueue(t[0], t[1]);
        enqueue(t[1], t[2]);
        enqueue(t[2], t[0]);
    }

    let flips = 0;
    const maxFlips = numTris * 12;
    let head = 0;

    while (head < queue.length && flips < maxFlips) {
        const [u0, v0, k] = queue[head++];
        inQueue.delete(k);

        let he1 = halfEdge.get(u0 * numPts + v0);
        let he2 = halfEdge.get(v0 * numPts + u0);
        if (he1 === undefined || he2 === undefined) continue;

        const t1Idx = (he1 / 3) | 0, e1 = he1 % 3;
        const t2Idx = (he2 / 3) | 0, e2 = he2 % 3;
        if (t1Idx === t2Idx) continue;

        const t1 = tris[t1Idx];
        const t2 = tris[t2Idx];
        // t1 has directed edge u -> v with opposite p; t2 has v -> u with opposite q
        const u = t1[e1];
        const v = t1[(e1 + 1) % 3];
        const p = t1[(e1 + 2) % 3];
        const q = t2[(e2 + 2) % 3];
        if (p === q) continue;

        const P = pts[p], Q = pts[q], U = pts[u], V = pts[v];
        // Quad (u, q, v, p) must be strictly convex
        const areaA = orient2d(P, Q, V);
        const areaB = orient2d(Q, P, U);
        if (!(areaA > 1e-9 && areaB > 1e-9)) continue;

        // Opposite-angle Delaunay test: flip iff angle(upv) + angle(vqu) > pi
        const pux = U[0] - P[0], puy = U[1] - P[1];
        const pvx = V[0] - P[0], pvy = V[1] - P[1];
        const qvx = V[0] - Q[0], qvy = V[1] - Q[1];
        const qux = U[0] - Q[0], quy = U[1] - Q[1];

        const cosA = pux * pvx + puy * pvy;
        const sinA = pux * pvy - puy * pvx;
        const cosB = qvx * qux + qvy * quy;
        const sinB = qvx * quy - qvy * qux;
        if (!(sinA > 0 && sinB > 0)) continue;

        const det = cosA * sinB + cosB * sinA;
        const tol = -1e-7 * (sinA * sinB + Math.abs(cosA * cosB));
        if (det < tol) {
            clearTriEdges(t1Idx);
            clearTriEdges(t2Idx);
            tris[t1Idx] = [p, q, v];
            tris[t2Idx] = [q, p, u];
            setTriEdges(t1Idx);
            setTriEdges(t2Idx);
            flips++;

            enqueue(u, q);
            enqueue(q, v);
            enqueue(v, p);
            enqueue(p, u);
        }
    }

    return tris;
}

function dedupRingPoints(ring) {
    const out = [];
    for (let i = 0; i < ring.length; i++) {
        const p = ring[i];
        if (out.length > 0) {
            const prev = out[out.length - 1];
            if (Math.hypot(p[0] - prev[0], p[1] - prev[1]) < 1e-6) continue;
        }
        out.push(p);
    }
    while (out.length > 2) {
        const first = out[0];
        const last = out[out.length - 1];
        if (Math.hypot(first[0] - last[0], first[1] - last[1]) < 1e-6) {
            out.pop();
        } else {
            break;
        }
    }
    return out;
}

export function triangulatePart(part) {
    const cleanExt = dedupRingPoints(part.exterior);
    const cleanHoles = part.holes.map(dedupRingPoints).filter(h => h.length >= 3);

    const contourV2 = cleanExt.map(p => new Vector2(p[0], p[1]));
    const holesV2 = cleanHoles.map(h => h.map(p => new Vector2(p[0], p[1])));
    const rawFaces = ShapeUtils.triangulateShape(contourV2, holesV2);

    // Build pts & ringRanges AFTER triangulateShape (which runs removeDupEndPts in-place)
    const pts = [];
    const ringRanges = [];
    if (contourV2.length >= 3) {
        ringRanges.push([pts.length, contourV2.length]);
        for (let i = 0; i < contourV2.length; i++) {
            pts.push([contourV2[i].x, contourV2[i].y]);
        }
    }
    for (let hi = 0; hi < holesV2.length; hi++) {
        const hr = holesV2[hi];
        if (hr.length < 3) continue;
        ringRanges.push([pts.length, hr.length]);
        for (let i = 0; i < hr.length; i++) {
            pts.push([hr[i].x, hr[i].y]);
        }
    }

    const totalPts = pts.length;
    const tris = [];
    for (let i = 0; i < rawFaces.length; i++) {
        const f = rawFaces[i];
        const i0 = f[0], i1 = f[1], i2 = f[2];
        if (i0 < 0 || i1 < 0 || i2 < 0 || i0 >= totalPts || i1 >= totalPts || i2 >= totalPts) continue;
        if (i0 === i1 || i1 === i2 || i2 === i0) continue;
        const a = pts[i0], b = pts[i1], c = pts[i2];
        const cross = orient2d(a, b, c);
        if (Math.abs(cross) <= 1e-12) continue;
        tris.push(cross < 0 ? [i0, i2, i1] : [i0, i1, i2]);
    }

    refineConstrainedDelaunay(pts, tris, ringRanges);
    return { pts, tris, ringRanges };
}

export function extrudeParts(trace, options = {}) {
    const { w, h, parts, artBBox } = trace;
    if (!parts || parts.length === 0) {
        return null;
    }

    const longest = Math.max(w, h);
    const mode = options.stackLayers ? 'size' : (options.mode || 'height');
    let scale;
    if (mode === 'height') {
        const targetH = Math.max(0.001, Number(options.height) || 1.0);
        scale = artBBox.heightPx > 0 ? targetH / artBBox.heightPx : targetH / longest;
    } else {
        const targetS = Math.max(0.001, Number(options.size) || 1.0);
        scale = targetS / longest;
    }

    const depthMm = Number(options.depthMm);
    const depth = (depthMm > 0)
        ? depthMm / 1000.0
        : (Math.max(0.001, Number(options.depth) || 0.06) * longest * scale);

    // Build triangulated per-part data (used by GLB, OBJ clean n-gon writer, STL, and 3D preview)
    const partMeshes = parts.map(part => triangulatePart(part));

    // Flat-shaded vertex/index buffers (matches make_flat in png_extrude.py)
    const posArr = [];
    const nrmArr = [];
    const uvGltfArr = [];
    const indicesArr = [];
    const vertDedup = new Map();

    let minX = Infinity, minY = Infinity, minZ = 0;
    let maxX = -Infinity, maxY = -Infinity, maxZ = depth;

    const addFlatVert = (partIdx, localPtIdx, zVal, nx, ny, nz, px, py) => {
        const qnx = Math.round(nx * 10000);
        const qny = Math.round(ny * 10000);
        const qnz = Math.round(nz * 10000);
        const zBit = zVal > 0 ? 1 : 0;
        const key = `${partIdx}:${localPtIdx}:${zBit}:${qnx},${qny},${qnz}`;
        let idx = vertDedup.get(key);
        if (idx !== undefined) return idx;

        idx = posArr.length / 3;
        const vx = (px - w / 2.0) * scale;
        const vy = (py + h / 2.0) * scale;
        const vz = zVal;

        if (vx < minX) minX = vx;
        if (vx > maxX) maxX = vx;
        if (vy < minY) minY = vy;
        if (vy > maxY) maxY = vy;

        posArr.push(vx, vy, vz);
        nrmArr.push(nx, ny, nz);
        // glTF 2.0 UV origin (0,0) is top-left of PNG; py = -y_img => y_img / h = -py / h
        uvGltfArr.push(px / w, -py / h);
        vertDedup.set(key, idx);
        return idx;
    };

    for (let pi = 0; pi < partMeshes.length; pi++) {
        const { pts, tris, ringRanges } = partMeshes[pi];

        // Front (+Z) and Back (-Z) caps
        for (let ti = 0; ti < tris.length; ti++) {
            const [i0, i1, i2] = tris[ti];
            const p0 = pts[i0], p1 = pts[i1], p2 = pts[i2];

            const f0 = addFlatVert(pi, i0, depth, 0, 0, 1, p0[0], p0[1]);
            const f1 = addFlatVert(pi, i1, depth, 0, 0, 1, p1[0], p1[1]);
            const f2 = addFlatVert(pi, i2, depth, 0, 0, 1, p2[0], p2[1]);
            indicesArr.push(f0, f1, f2);

            const b0 = addFlatVert(pi, i0, 0, 0, 0, -1, p0[0], p0[1]);
            const b2 = addFlatVert(pi, i2, 0, 0, 0, -1, p2[0], p2[1]);
            const b1 = addFlatVert(pi, i1, 0, 0, 0, -1, p1[0], p1[1]);
            indicesArr.push(b0, b2, b1);
        }

        // Side walls (flat outward normal per outline edge)
        for (const [off, k] of ringRanges) {
            for (let i = 0; i < k; i++) {
                const a = off + i;
                const b = off + ((i + 1) % k);
                const pa = pts[a], pb = pts[b];
                const ex = pb[0] - pa[0];
                const ey = pb[1] - pa[1];
                const len = Math.hypot(ex, ey);
                if (len <= 1e-9) continue;
                const nx = ey / len;
                const ny = -ex / len;

                const ba = addFlatVert(pi, a, 0, nx, ny, 0, pa[0], pa[1]);
                const bb = addFlatVert(pi, b, 0, nx, ny, 0, pb[0], pb[1]);
                const tb = addFlatVert(pi, b, depth, nx, ny, 0, pb[0], pb[1]);
                const ta = addFlatVert(pi, a, depth, nx, ny, 0, pa[0], pa[1]);

                if (ba !== bb && bb !== tb && tb !== ba) indicesArr.push(ba, bb, tb);
                if (ba !== tb && tb !== ta && ta !== ba) indicesArr.push(ba, tb, ta);
            }
        }
    }

    const positions = new Float32Array(posArr);
    const normals = new Float32Array(nrmArr);
    const uvsGltf = new Float32Array(uvGltfArr);
    const indices = new Uint32Array(indicesArr);

    return {
        w,
        h,
        scale,
        depth,
        partMeshes,
        positions,
        normals,
        uvsGltf,
        indices,
        bounds: {
            min: [minX, minY, minZ],
            max: [maxX, maxY, maxZ]
        },
        extents: [maxX - minX, maxY - minY, maxZ - minZ],
        stats: {
            shapes: partMeshes.length,
            holes: trace.totalHoles,
            vertices: positions.length / 3,
            triangles: indices.length / 3
        }
    };
}

function pad4(n) {
    return (n + 3) & ~3;
}

export function sanitizeModelStem(name) {
    const raw = String(name || '').replace(/\.png$/i, '').trim();
    const cleaned = raw.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
    return cleaned || 'model';
}

export function exportGLB(extruded, pngBytes, textured, modelName = 'extruded') {
    const { positions, normals, uvsGltf, indices, bounds } = extruded;
    const vertCount = positions.length / 3;
    const idxCount = indices.length;
    const useTexture = Boolean(textured && pngBytes && pngBytes.byteLength > 0);
    const safeName = sanitizeModelStem(modelName);

    const useU16 = vertCount <= 65535;
    let idxTyped = indices;
    if (useU16) {
        idxTyped = new Uint16Array(idxCount);
        for (let i = 0; i < idxCount; i++) idxTyped[i] = indices[i];
    }

    const posBytes = new Uint8Array(positions.buffer, positions.byteOffset, positions.byteLength);
    const nrmBytes = new Uint8Array(normals.buffer, normals.byteOffset, normals.byteLength);
    const uvBytes = new Uint8Array(uvsGltf.buffer, uvsGltf.byteOffset, uvsGltf.byteLength);
    const idxBytes = new Uint8Array(idxTyped.buffer, idxTyped.byteOffset, idxTyped.byteLength);

    const chunks = [];
    let binOffset = 0;
    const addBinSlice = (u8, target) => {
        const byteOffset = binOffset;
        const byteLength = u8.byteLength;
        const padded = pad4(byteLength);
        chunks.push({ u8, padded });
        binOffset += padded;
        const view = { buffer: 0, byteOffset, byteLength };
        if (target) view.target = target;
        return view;
    };

    const bufferViews = [];
    const accessors = [];

    let maxIdx = 0;
    for (let i = 0; i < idxCount; i++) {
        if (indices[i] > maxIdx) maxIdx = indices[i];
    }

    // 0: indices
    bufferViews.push(addBinSlice(idxBytes, 34963));
    accessors.push({
        bufferView: 0,
        componentType: useU16 ? 5123 : 5125, // UNSIGNED_SHORT or UNSIGNED_INT
        count: idxCount,
        type: 'SCALAR',
        min: [0],
        max: [idxCount > 0 ? maxIdx : 0]
    });

    // 1: POSITION
    bufferViews.push(addBinSlice(posBytes, 34962));
    accessors.push({
        bufferView: 1,
        componentType: 5126, // FLOAT
        count: vertCount,
        type: 'VEC3',
        min: bounds.min,
        max: bounds.max
    });

    // 2: NORMAL
    bufferViews.push(addBinSlice(nrmBytes, 34962));
    accessors.push({
        bufferView: 2,
        componentType: 5126, // FLOAT
        count: vertCount,
        type: 'VEC3'
    });

    const attributes = { POSITION: 1, NORMAL: 2 };

    let images, samplers, textures, material;
    if (useTexture) {
        // 3: TEXCOORD_0
        bufferViews.push(addBinSlice(uvBytes, 34962));
        accessors.push({
            bufferView: 3,
            componentType: 5126,
            count: vertCount,
            type: 'VEC2'
        });
        attributes.TEXCOORD_0 = 3;

        // 4: embedded PNG image
        const imgU8 = pngBytes instanceof Uint8Array ? pngBytes : new Uint8Array(pngBytes);
        const imgViewIdx = bufferViews.length;
        bufferViews.push(addBinSlice(imgU8, undefined));
        images = [{ bufferView: imgViewIdx, mimeType: 'image/png', name: safeName }];
        samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }];
        textures = [{ sampler: 0, source: 0 }];
        material = {
            name: 'mat',
            pbrMetallicRoughness: {
                baseColorFactor: [1.0, 1.0, 1.0, 1.0],
                baseColorTexture: { index: 0 },
                metallicFactor: 0.0,
                roughnessFactor: 1.0
            },
            alphaMode: 'OPAQUE'
        };
    } else {
        material = {
            name: 'mat',
            pbrMetallicRoughness: {
                baseColorFactor: [0.85, 0.85, 0.85, 1.0],
                metallicFactor: 0.0,
                roughnessFactor: 1.0
            },
            alphaMode: 'OPAQUE'
        };
    }

    const gltf = {
        asset: { version: '2.0', generator: 'MA2 Hub PNG Extruder' },
        scene: 0,
        scenes: [{ nodes: [0] }],
        nodes: [{ name: safeName, mesh: 0 }],
        meshes: [{
            name: safeName,
            primitives: [{
                attributes,
                indices: 0,
                material: 0,
                mode: 4 // TRIANGLES
            }]
        }],
        materials: [material],
        accessors,
        bufferViews,
        buffers: [{ byteLength: binOffset }]
    };

    if (useTexture) {
        gltf.textures = textures;
        gltf.images = images;
        gltf.samplers = samplers;
    }

    const jsonBytes = new TextEncoder().encode(JSON.stringify(gltf));
    const jsonPaddedLen = pad4(jsonBytes.byteLength);
    const binPaddedLen = pad4(binOffset);
    const totalLen = 12 + 8 + jsonPaddedLen + 8 + binPaddedLen;

    const out = new Uint8Array(totalLen);
    const dv = new DataView(out.buffer);

    // GLB Header
    dv.setUint32(0, 0x46546C67, true); // 'glTF'
    dv.setUint32(4, 2, true);          // version 2
    dv.setUint32(8, totalLen, true);

    // JSON Chunk
    dv.setUint32(12, jsonPaddedLen, true);
    dv.setUint32(16, 0x4E4F534A, true); // 'JSON'
    out.set(jsonBytes, 20);
    for (let i = jsonBytes.byteLength; i < jsonPaddedLen; i++) {
        out[20 + i] = 0x20; // space padding per glTF spec
    }

    // BIN Chunk
    const binHeaderOff = 20 + jsonPaddedLen;
    dv.setUint32(binHeaderOff, binPaddedLen, true);
    dv.setUint32(binHeaderOff + 4, 0x004E4942, true); // 'BIN\0'

    let cursor = binHeaderOff + 8;
    for (const c of chunks) {
        out.set(c.u8, cursor);
        cursor += c.padded;
    }

    return out;
}

// Fully triangulated Wavefront OBJ + MTL exporter (compatible with Syncronorm Depence, Capture, Blender, Assimp)
export function exportOBJ(extruded, baseName, textured) {
    const { w, h, scale, depth, partMeshes } = extruded;
    const safeBase = sanitizeModelStem(baseName);

    const vLines = [];
    const vtLines = [];
    const vnLines = ['vn 0.000000 0.000000 1.000000', 'vn 0.000000 0.000000 -1.000000'];
    const fLines = [];

    let vCount = 0;
    let vtCount = 0;
    let vnCount = 2;

    for (let pi = 0; pi < partMeshes.length; pi++) {
        const { pts, tris, ringRanges } = partMeshes[pi];
        const n = pts.length;
        if (n < 3 || tris.length === 0) continue;

        const vb = vCount;
        const tb = vtCount;

        for (let i = 0; i < n; i++) {
            const vx = (pts[i][0] - w / 2.0) * scale;
            const vy = (pts[i][1] + h / 2.0) * scale;
            vLines.push(`v ${vx.toFixed(6)} ${vy.toFixed(6)} 0.000000`);
        }
        for (let i = 0; i < n; i++) {
            const vx = (pts[i][0] - w / 2.0) * scale;
            const vy = (pts[i][1] + h / 2.0) * scale;
            vLines.push(`v ${vx.toFixed(6)} ${vy.toFixed(6)} ${depth.toFixed(6)}`);
        }
        vCount += 2 * n;

        for (let i = 0; i < n; i++) {
            // OBJ vt origin (0,0) is bottom-left; pts[i][1] = -y_img => 1 + pts[i][1]/h = 1 - y_img/h
            const u = Math.max(0, Math.min(1, pts[i][0] / w));
            const v = Math.max(0, Math.min(1, 1.0 + pts[i][1] / h));
            vtLines.push(`vt ${u.toFixed(6)} ${v.toFixed(6)}`);
        }
        vtCount += n;

        const B = (i) => `${vb + i + 1}/${tb + i + 1}`;
        const T = (i) => `${vb + n + i + 1}/${tb + i + 1}`;

        // Always emit clean 3-vertex triangles so Assimp / Depence / real-time importers never fail on concave n-gons
        for (let ti = 0; ti < tris.length; ti++) {
            const [t0, t1, t2] = tris[ti];
            if (t0 === t1 || t1 === t2 || t2 === t0) continue;
            if (t0 < 0 || t1 < 0 || t2 < 0 || t0 >= n || t1 >= n || t2 >= n) continue;
            fLines.push(`f ${T(t0)}/1 ${T(t1)}/1 ${T(t2)}/1`);
            fLines.push(`f ${B(t0)}/2 ${B(t2)}/2 ${B(t1)}/2`);
        }

        for (const [off, k] of ringRanges) {
            for (let i = 0; i < k; i++) {
                const a = off + i;
                const b = off + ((i + 1) % k);
                if (a === b || a < 0 || b < 0 || a >= n || b >= n) continue;
                const ex = pts[b][0] - pts[a][0];
                const ey = pts[b][1] - pts[a][1];
                const len = Math.hypot(ex, ey);
                if (len <= 1e-9) continue;
                vnCount++;
                vnLines.push(`vn ${(ey / len).toFixed(6)} ${(-ex / len).toFixed(6)} 0.000000`);
                fLines.push(`f ${B(a)}/${vnCount} ${B(b)}/${vnCount} ${T(b)}/${vnCount}`);
                fLines.push(`f ${B(a)}/${vnCount} ${T(b)}/${vnCount} ${T(a)}/${vnCount}`);
            }
        }
    }

    const objText = [
        `mtllib ${safeBase}.mtl`,
        `o ${safeBase}`,
        `usemtl mat`,
        ...vLines,
        ...vtLines,
        ...vnLines,
        ...fLines,
        ''
    ].join('\n');

    const texFilename = textured ? `${safeBase}_tex.png` : null;
    const kdLine = textured ? 'Kd 1.000000 1.000000 1.000000' : 'Kd 0.850000 0.850000 0.850000';
    const mtlLines = [
        'newmtl mat',
        'Ka 0.000000 0.000000 0.000000',
        kdLine,
        'Ks 0.000000 0.000000 0.000000',
        'Ns 10.000000',
        'd 1.000000',
        'illum 2'
    ];
    if (texFilename) mtlLines.push(`map_Kd ${texFilename}`);
    mtlLines.push('');

    return {
        safeBase,
        objText,
        mtlText: mtlLines.join('\n'),
        texFilename
    };
}

export function exportSTL(extruded, modelName = 'extruded') {
    const { positions, indices } = extruded;
    const triCount = indices.length / 3;
    const out = new Uint8Array(84 + triCount * 50);
    const dv = new DataView(out.buffer);

    const headerStr = `MA2 Hub PNG Extruder - ${modelName}`.slice(0, 79);
    const hdrBytes = new TextEncoder().encode(headerStr);
    out.set(hdrBytes.subarray(0, 79), 0);
    dv.setUint32(80, triCount, true);

    let off = 84;
    for (let i = 0; i < indices.length; i += 3) {
        const i0 = indices[i] * 3;
        const i1 = indices[i + 1] * 3;
        const i2 = indices[i + 2] * 3;

        const ax = positions[i0], ay = positions[i0 + 1], az = positions[i0 + 2];
        const bx = positions[i1], by = positions[i1 + 1], bz = positions[i1 + 2];
        const cx = positions[i2], cy = positions[i2 + 1], cz = positions[i2 + 2];

        const ux = bx - ax, uy = by - ay, uz = bz - az;
        const vx = cx - ax, vy = cy - ay, vz = cz - az;
        let nx = uy * vz - uz * vy;
        let ny = uz * vx - ux * vz;
        let nz = ux * vy - uy * vx;
        const len = Math.hypot(nx, ny, nz) || 1.0;
        nx /= len; ny /= len; nz /= len;

        dv.setFloat32(off, nx, true);
        dv.setFloat32(off + 4, ny, true);
        dv.setFloat32(off + 8, nz, true);

        dv.setFloat32(off + 12, ax, true);
        dv.setFloat32(off + 16, ay, true);
        dv.setFloat32(off + 20, az, true);

        dv.setFloat32(off + 24, bx, true);
        dv.setFloat32(off + 28, by, true);
        dv.setFloat32(off + 32, bz, true);

        dv.setFloat32(off + 36, cx, true);
        dv.setFloat32(off + 40, cy, true);
        dv.setFloat32(off + 44, cz, true);

        dv.setUint16(off + 48, 0, true);
        off += 50;
    }
    return out;
}

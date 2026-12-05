precision highp float;

uniform vec2 resolution;
uniform vec2 paperSize;
uniform vec2 source;
uniform sampler2D travel;
uniform vec4 grid;
uniform float cell;

float arrivalAt(vec2 p) {
  vec2 uv = ((p - source)/cell + grid.zw) / grid.xy;
  return dot(texture2D(travel, uv).rg, vec2(1, 1.0/255.0));
}

// The lattice gradients and all flow fields are fixed to the sheet. A fibre
// that has absorbed pigment stays wet as the front moves past it.
const vec2 seed = vec2(8.71, 13.29);

vec2 gradient(vec2 cell) {
  vec3 h = fract(cell.xyx * vec3(.1031, .1030, .0973));
  h += dot(h, h.yxz + 33.33);
  float angle = fract((h.x + h.y) * h.z) * 6.2831853;
  return vec2(cos(angle), sin(angle));
}

// Gradient noise and its analytic derivative from the same four samples.
vec3 noiseD(vec2 p) {
  vec2 cell = floor(p), f = fract(p);
  vec2 u = f*f*f*(f*(f*6.0 - 15.0) + 10.0);
  vec2 du = 30.0*f*f*(f - 1.0)*(f - 1.0);
  vec2 a = gradient(cell), b = gradient(cell + vec2(1, 0));
  vec2 c = gradient(cell + vec2(0, 1)), d = gradient(cell + 1.0);
  float va = dot(a, f), vb = dot(b, f - vec2(1, 0));
  float vc = dot(c, f - vec2(0, 1)), vd = dot(d, f - 1.0);
  float lo = mix(va, vb, u.x), hi = mix(vc, vd, u.x);
  vec2 grad = mix(mix(a, b, u.x), mix(c, d, u.x), u.y)
            + du * vec2(mix(vb - va, vd - vc, u.y), hi - lo);
  return vec3(mix(lo, hi, u.y), grad);
}

float fbm(vec2 p) {
  float sum = 0.0, weight = 1.0;
  for (int octave = 0; octave < 4; octave++) {
    sum += weight * noiseD(p).x;
    p = mat2(1.98, .36, -.36, 1.98) * p + vec2(13.7, 5.4);
    weight *= .48;
  }
  return sum;
}

// Backtrace the paper coordinates through a divergence-free velocity field.
// At different scales the same curl forms broad folds and tiny eddies.
vec2 advect(vec2 p, float scale, float stepSize) {
  for (int i = 0; i < 4; i++) {
    vec2 grad = noiseD(p / scale + seed).yz;
    p += stepSize * vec2(grad.y, -grad.x);
  }
  return p;
}

float capillaries(vec2 p) {
  float bend = 44.0 * noiseD(p / vec2(153, 80) + seed).x
             + 8.0 * noiseD(p / vec2(47, 21) - seed).x;
  vec2 strand = vec2(p.x, p.y + bend - .2*p.x);
  float trunk = noiseD(strand / vec2(160, 18) + seed).x;
  float tributary = fbm(strand / vec2(69, 6) - seed + trunk);
  float splitting = exp(-7.0 * abs(tributary + .7*trunk));
  float supply = smoothstep(-.45, .46, noiseD(p / 132.0 + seed).x);
  return (50.0 + 85.0*supply)*trunk + (13.0 + 19.0*supply)*tributary
       + (8.0 + 28.0*supply)*splitting;
}

void main() {
  vec2 uv = gl_FragCoord.xy / resolution;
  vec2 p = vec2(uv.x, 1.0 - uv.y) * paperSize;
  float unit = clamp(min(paperSize.x, paperSize.y) / 780.0, .58, 1.45);
  vec2 q = p / unit;

  // Pores split the tips before larger currents stretch them into filaments.
  vec2 pore = q + 11.0 * vec2(noiseD(q*.045 + seed).x, noiseD(q*.053 - seed).x);
  q += 1.1 * vec2(fbm(pore / vec2(7, 2) + seed), fbm(pore / vec2(2, 6) - seed));
  q = advect(q, 12.0, .52);
  q = advect(q, 96.0, 4.6);
  q = advect(q, 32.0, 1.5);
  q += .9 * vec2(fbm(q*.27 + seed), fbm(q*.31 - seed));

  // Feed the advancing channels away from the button in both directions.
  // Warp strength is zero at the source, so both palettes begin underneath
  // the control even after scrolling or changing the viewport.
  vec2 delta = p - source;
  vec2 direction = delta / max(length(delta), .001);
  vec2 fibres = vec2(capillaries(vec2(q.x*sign(delta.x), q.y)),
                     capillaries(vec2(q.y*sign(delta.y), q.x) + 153.0));
  float influence = smoothstep(0.0, 128.0*unit, length(delta));
  vec2 material = mix(p, (q - direction*fibres)*unit, influence);
  float arrival = max(arrivalAt(material), .38*arrivalAt(p));

  // A porous tip wets gradually. Dense channels saturate more quickly.
  // (2R + G)/3 stores arrival * uptake; B stores the local uptake. Quantize
  // uptake before packing so the decoder reconstructs the same arrival time.
  float uptake = .50 + .50*smoothstep(-.4, .4, noiseD(pore / 23.0).x);
  uptake = floor(uptake*15.0 + .5)*16.0/255.0;
  float t = clamp(arrival, 0.0, .99) * uptake * 255.0;
  // Store the two fractional bits as a small offset from red. Adjacent
  // pixels then compress well while preserving subpixel timing.
  float high = floor(t);
  gl_FragColor = vec4(high/255.0, (high + floor(fract(t)*3.0 + .5))/255.0, uptake, 1);
}

// چاپ تتوها در بافت پوست.
//
// هر بخش بدن (کاشی) یک بافت جوهر دارد که فقط وقتی تتویی روی آن باشد ساخته می‌شود. تتو دو مرحله دارد:
//   ۱) مُهر: طرح به «غلظت رنگدانه» تبدیل و به اندازه‌ی واقعی (میلی‌متر پوست) پخش می‌شود.
//   ۲) چاپ: مثلث‌های وصله (ink-patch.js) مُهر را در UV جوهر می‌نشانند.
// بافت خروجی: RGB = جذرِ سهم نوری که از جوهر رد می‌شود (۱ یعنی پوست خالی)، A = بازتاب خود رنگدانه.
// تتوهای روی هم در هم ضرب می‌شوند، پس جوهر تیره هرگز با جوهر روشن پاک نمی‌شود.
import * as THREE from 'three';

const D_MAX = 4.6; // غلظتی که در آن ۱٪ نور رد می‌شود؛ سقف کانال‌های مُهر
const SKIRT = 6 / 2048; // امتداد طرح بیرون از لبه‌ی هر تکه‌ی UV، تا فیلتر بافت درز نشان ندهد
const STATE_SIZE = 512; // سرخی و برق تتوی تازه پهن و نرم‌اند

const QUAD_VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';
const PRINT_VERTEX = 'varying vec2 vArt; void main() { vArt = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';

const BLUR = /* glsl */`
  uniform sampler2D source;
  uniform vec2 axis;      // یک گام نمونه‌برداری
  uniform float reach;    // انحراف معیار بر حسب گام
  uniform bool fromArt;
  uniform bool colour;
  varying vec2 vUv;
  vec4 fetchInk( vec2 uv ) {
    vec4 t = texture2D( source, uv );
    if ( ! fromArt ) return t;
    vec3 lin = mix( t.rgb / 12.92, pow( ( t.rgb + 0.055 ) / 1.055, vec3( 2.4 ) ), step( 0.04045, t.rgb ) );
    vec3 d = - log( max( lin, vec3( 0.0101 ) ) ) / ${D_MAX.toFixed(1)};
    if ( ! colour ) d = vec3( dot( d, vec3( 0.3, 0.6, 0.1 ) ) );
    // رنگدانه‌ی روشن (سفید، زرد، رنگ‌های پاستلی) خودش هم نور پس می‌دهد؛ مشکی و خاکستری نه
    float bright = max( lin.r, max( lin.g, lin.b ) );
    return vec4( d, colour ? t.a * bright : 0.0 );
  }
  void main() {
    vec4 sum = vec4( 0.0 );
    float total = 0.0;
    for ( int i = - 8; i <= 8; i ++ ) {
      float x = float( i );
      float w = exp( - 0.5 * x * x / max( reach * reach, 0.0001 ) );
      sum += w * fetchInk( vUv + axis * x );
      total += w;
    }
    gl_FragColor = sum / total;
  }
`;

const PRINT = /* glsl */`
  uniform sampler2D stamp;
  uniform sampler2D grain;
  uniform vec2 sizeMm;
  uniform bool wrapped;    // بازوبند یا آستین: طرح دور عضو تکرار می‌شود
  uniform vec2 repeat;
  uniform float density;
  uniform float haze;
  uniform float warmFade;
  uniform float coolFade;
  uniform vec3 tint;
  uniform vec3 dermis;     // رنگ میانگین پوست؛ مه بافت مستقل از رنگ پوست دیده می‌شود
  varying vec2 vArt;
  void main() {
    if ( vArt.y < 0.0 || vArt.y > 1.0 ) discard;
    vec2 at = vArt * repeat;
    if ( wrapped ) at = fract( at ); else if ( vArt.x < 0.0 || vArt.x > 1.0 ) discard;
    vec4 s = textureGrad( stamp, at, dFdx( vArt * repeat ), dFdy( vArt * repeat ) );
    // پوست رنگدانه را یکدست نمی‌گیرد: دانه‌ی ریز سوزن و لکه‌های چند میلی‌متری
    vec2 mm = vArt * sizeMm;
    float fine = texture2D( grain, mm / 9.0 ).b;
    float patchy = texture2D( grain, mm / 60.0 ).a;
    float take = 1.0 + ( fine - 0.5 ) * 0.34 + ( patchy - 0.5 ) * 0.22;
    vec3 d = s.rgb * ${D_MAX.toFixed(1)};
    float grey = min( d.r, min( d.g, d.b ) );
    vec3 hue = d - grey;
    float warm = clamp( ( hue.b - hue.r ) / ( hue.b + hue.r + 0.001 ) * 0.5 + 0.5, 0.0, 1.0 );
    d = ( grey * tint + hue * mix( coolFade, warmFade, warm ) ) * density * take;
    vec3 through = exp( - d );
    float dark = 1.0 - dot( through, vec3( 0.3, 0.6, 0.1 ) );
    // بافتِ روی رنگدانه نور آبی را بیشتر پس می‌دهد؛ برای همین مشکیِ کهنه خاکستری-آبی دیده می‌شود
    // و حتی مشکیِ تازه هم سیاه مطلق نیست، چون چند ده میکرون پوست رویش نشسته است
    through += dark * dark * ( vec3( 0.019, 0.0175, 0.016 ) + haze * vec3( 0.030, 0.043, 0.054 ) ) / dermis;
    float scatter = s.a * min( 1.0, density ) * mix( 1.0, warmFade, 0.5 );
    gl_FragColor = vec4( sqrt( clamp( through, 0.0, 1.0 ) ), scatter );
  }
`;

const STATE = /* glsl */`
  uniform sampler2D stamp;
  uniform vec2 sizeMm;
  uniform vec2 repeat;
  uniform bool wrapped;
  uniform float fresh;
  varying vec2 vArt;
  float ink( float blurMm ) {
    vec2 px = vec2( textureSize( stamp, 0 ) );
    float lod = log2( max( 1.0, blurMm * px.x * repeat.x / sizeMm.x ) );
    vec4 s = textureLod( stamp, wrapped ? fract( vArt * repeat ) : vArt, lod );
    return clamp( dot( s.rgb, vec3( 1.2 ) ) + s.a, 0.0, 1.0 );
  }
  void main() {
    if ( vArt.y < 0.0 || vArt.y > 1.0 || ( ! wrapped && ( vArt.x < 0.0 || vArt.x > 1.0 ) ) ) discard;
    // R سرخی، G برجستگی، B برق پماد
    gl_FragColor = vec4( vec3( sqrt( ink( 7.0 ) ), ink( 1.4 ), sqrt( ink( 3.0 ) ) ) * fresh, 1.0 );
  }
`;

/** لبه‌های بیرونیِ تکه‌های UV یک کاشی را پیدا می‌کند و برای هر کدام نواری به بیرون می‌سازد */
export function buildSkirts({ position, uv }, grow = SKIRT * 2) {
  const edges = new Map();
  const id = (i) => Math.round(position[i * 3] * 3e5) + ',' + Math.round(position[i * 3 + 1] * 3e5);
  const count = position.length / 3;
  for (let t = 0; t < count; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = t + k; const b = t + ((k + 1) % 3);
      const [ia, ib] = [id(a), id(b)];
      const key = ia < ib ? ia + '|' + ib : ib + '|' + ia;
      if (edges.has(key)) edges.set(key, null); else edges.set(key, { a, b, c: t + ((k + 2) % 3) });
    }
  }
  const out = { position: [], uv: [] };
  for (const e of edges.values()) {
    if (!e) continue;
    const P = (i) => [position[i * 3], position[i * 3 + 1]];
    const [a, b, c] = [P(e.a), P(e.b), P(e.c)];
    const dx = b[0] - a[0]; const dy = b[1] - a[1];
    const l = Math.hypot(dx, dy);
    if (l < 1e-9) continue;
    let nx = dy / l; let ny = -dx / l;
    if ((c[0] - a[0]) * nx + (c[1] - a[1]) * ny > 0) { nx = -nx; ny = -ny; }
    // نگاشت خطیِ همان مثلث، تا طرح در نوار ادامه پیدا کند نه اینکه کش بیاید
    const det = dx * (c[1] - a[1]) - (c[0] - a[0]) * dy;
    if (Math.abs(det) < 1e-14) continue;
    const art = (x, y) => {
      const s = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / det;
      const q = (dx * (y - a[1]) - (x - a[0]) * dy) / det;
      return [0, 1].map((m) => uv[e.a * 2 + m] + s * (uv[e.b * 2 + m] - uv[e.a * 2 + m]) + q * (uv[e.c * 2 + m] - uv[e.a * 2 + m]));
    };
    const ends = [a, b, [b[0] + nx * grow, b[1] + ny * grow], [a[0] + nx * grow, a[1] + ny * grow]];
    for (const k of [0, 1, 2, 0, 2, 3]) {
      out.position.push(ends[k][0], ends[k][1], 0);
      out.uv.push(...art(ends[k][0], ends[k][1]));
    }
  }
  return out;
}

const geometryOf = ({ position, uv }) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
};

/**
 * @param {object} opts
 * @param {THREE.WebGLRenderer} opts.renderer
 * @param {number} opts.tileSize پیکسل هر ضلع بافت کاشی
 * @param {THREE.Texture} opts.grain بافت ریزبافت پوست (منبع نویز)
 * @param {(tile: string, maps: {ink: THREE.Texture | null, state: THREE.Texture | null}) => void} opts.onTile
 */
export function createInkAtlas({ renderer, tileSize, grain, onTile }) {
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  const quadScene = new THREE.Scene();
  quadScene.add(quad);
  const blur = new THREE.ShaderMaterial({
    vertexShader: QUAD_VERTEX, fragmentShader: BLUR, depthTest: false, depthWrite: false,
    uniforms: { source: { value: null }, axis: { value: new THREE.Vector2() }, reach: { value: 1 }, fromArt: { value: true }, colour: { value: false } },
  });
  const tiles = new Map(); // نام → { ink, state, dirty }
  const prints = new Map(); // id تتو → { stamp, tiles, uniforms, meshes }
  const dermis = new THREE.Vector3(0.6, 0.4, 0.3);

  const target = (w, h, opts = {}) => new THREE.WebGLRenderTarget(w, h, {
    depthBuffer: false, stencilBuffer: false, type: THREE.UnsignedByteType, colorSpace: THREE.NoColorSpace,
    minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, ...opts,
  });

  /** رندر در بافت بدون دست‌زدن به وضعیت رندرر اصلی */
  function draw(scene, rt, clear) {
    const before = renderer.getRenderTarget();
    const auto = renderer.autoClear; const shadows = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.autoClear = false;
    renderer.setRenderTarget(rt);
    // setClearColor رنگ را در آلفا ضرب می‌کند؛ «سفید با آلفای صفر» فقط از این راه نوشته می‌شود
    if (clear) renderer.getContext().clearBufferfv(renderer.getContext().COLOR, 0, clear);
    renderer.render(scene, camera);
    renderer.setRenderTarget(before);
    renderer.autoClear = auto;
    renderer.shadowMap.autoUpdate = shadows;
  }

  // ---------- ۱) مُهر ----------
  function renderStamp(p, { art, widthMm, spreadMm, mmPerPixel }) {
    const across = Math.min(2048, Math.max(256, Math.ceil(widthMm / mmPerPixel * 1.5)));
    const w = THREE.MathUtils.clamp(Math.round(art.aspect >= 1 ? across : across * art.aspect), 32, 2048);
    const h = THREE.MathUtils.clamp(Math.round(w / art.aspect), 32, 2048);
    if (p.stamp && (p.stamp.width !== w || p.stamp.height !== h)) { p.stamp.dispose(); p.stamp = null; }
    if (!p.stamp) {
      p.stamp = target(w, h);
      p.stamp.texture.anisotropy = 4;
    }
    const half = target(w, h, { generateMipmaps: false, minFilter: THREE.LinearFilter });
    // هشت نمونه در هر طرف باید ۲.۵ انحراف معیار را بپوشاند
    const sigma = Math.max(0.35, spreadMm / widthMm * w);
    const step = Math.max(1, sigma * 2.5 / 8);
    const u = blur.uniforms;
    quad.material = blur;
    u.reach.value = sigma / step;
    u.source.value = art.texture; u.fromArt.value = true; u.colour.value = art.colour; u.axis.value.set(step / w, 0);
    draw(quadScene, half);
    u.source.value = half.texture; u.fromArt.value = false; u.axis.value.set(0, step / h);
    draw(quadScene, p.stamp);
    half.dispose();
  }

  // ---------- ۲) چاپ ----------
  function printMaterial(uniforms, fragmentShader, blending) {
    return new THREE.ShaderMaterial({
      vertexShader: PRINT_VERTEX, fragmentShader, uniforms, side: THREE.DoubleSide,
      depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, ...blending,
    });
  }
  const MULTIPLY = {
    blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor,
    blendEquationAlpha: THREE.AddEquation, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  };
  // نوارهای لبه روی هم می‌افتند؛ با «کمینه» دوبار تیره نمی‌شوند
  const DARKEST = {
    blendEquation: THREE.MinEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    blendEquationAlpha: THREE.MaxEquation, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
  };
  const STRONGEST = {
    blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    blendEquationAlpha: THREE.MaxEquation, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
  };

  function createPrint() {
    const uniforms = {
      stamp: { value: null }, grain: { value: grain }, sizeMm: { value: new THREE.Vector2(1, 1) },
      repeat: { value: new THREE.Vector2(1, 1) }, wrapped: { value: false }, density: { value: 1 }, haze: { value: 0 }, warmFade: { value: 1 },
      coolFade: { value: 1 }, tint: { value: new THREE.Vector3(1, 1, 1) }, dermis: { value: dermis }, fresh: { value: 0 },
    };
    return {
      stamp: null, stampKey: '', uniforms, tiles: new Map(),
      body: printMaterial(uniforms, PRINT, MULTIPLY),
      edge: printMaterial(uniforms, PRINT, DARKEST),
      state: printMaterial(uniforms, STATE, STRONGEST),
    };
  }

  const touch = (p) => { for (const name of p.tiles.keys()) if (tiles.has(name)) tiles.get(name).dirty = true; };

  function dropGeometry(p) {
    for (const { body, edge } of p.tiles.values()) { body.dispose(); edge.dispose(); }
    p.tiles.clear();
  }

  /**
   * تتو را اضافه یا به‌روز می‌کند. patch فقط وقتی داده شود که جای تتو یا اندازه‌اش عوض شده باشد.
   * @param {number} id
   * repeat فقط برای بازوبند و آستین است: تعداد تکرار طرح دور عضو و در طول آن.
   * @param {{art: import('./ink-art.js').Art, look: object, widthMm: number, heightMm: number, repeat?: number[],
   *   mmPerPixel: number, patch?: Map<string, {position: number[], uv: number[]}>}} job
   */
  function set(id, job) {
    if (!prints.has(id)) prints.set(id, createPrint());
    const p = prints.get(id);
    if (job.patch) {
      touch(p);
      dropGeometry(p);
      for (const [name, part] of job.patch) p.tiles.set(name, { body: geometryOf(part), edge: geometryOf(buildSkirts(part)) });
    }
    const { look } = job;
    const [rx, ry] = job.repeat || [1, 1];
    const artMm = job.widthMm / rx;
    const key = [job.art.texture.id, artMm.toFixed(2), look.spreadMm.toFixed(4), job.mmPerPixel.toFixed(3)].join();
    if (key !== p.stampKey) {
      renderStamp(p, { art: job.art, widthMm: artMm, spreadMm: look.spreadMm, mmPerPixel: job.mmPerPixel });
      p.stampKey = key;
    }
    const u = p.uniforms;
    u.stamp.value = p.stamp.texture;
    u.sizeMm.value.set(job.widthMm, job.heightMm);
    u.repeat.value.set(rx, ry);
    u.wrapped.value = Boolean(job.repeat);
    u.density.value = look.density; u.haze.value = look.haze; u.warmFade.value = look.warmFade; u.coolFade.value = look.coolFade;
    u.fresh.value = look.fresh;
    u.tint.value.fromArray(look.tint);
    for (const name of p.tiles.keys()) if (!tiles.has(name)) tiles.set(name, { ink: null, state: null, dirty: true });
    touch(p);
  }

  function remove(id) {
    const p = prints.get(id);
    if (!p) return;
    touch(p);
    dropGeometry(p);
    if (p.stamp) p.stamp.dispose();
    p.body.dispose(); p.edge.dispose(); p.state.dispose();
    prints.delete(id);
  }

  /** کاشی‌های تغییرکرده را دوباره چاپ می‌کند. @returns {number} تعداد کاشی‌های چاپ‌شده */
  function flush() {
    let baked = 0;
    for (const [name, tile] of tiles) {
      if (!tile.dirty) continue;
      tile.dirty = false;
      baked++;
      const users = [...prints.values()].filter((p) => p.tiles.has(name));
      if (users.length === 0) { // آخرین تتوی این بخش پاک شد؛ حافظه آزاد می‌شود
        if (tile.ink) tile.ink.dispose();
        if (tile.state) tile.state.dispose();
        tiles.delete(name);
        onTile(name, { ink: null, state: null });
        continue;
      }
      if (!tile.ink) {
        tile.ink = target(tileSize, tileSize);
        tile.ink.texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      }
      const scene = new THREE.Scene();
      const stateScene = new THREE.Scene();
      users.forEach((p, i) => {
        const { body, edge } = p.tiles.get(name);
        const add = (to, geometry, material, order) => {
          const m = new THREE.Mesh(geometry, material);
          m.frustumCulled = false; m.renderOrder = order;
          to.add(m);
        };
        add(scene, body, p.body, i * 2);
        add(scene, edge, p.edge, i * 2 + 1);
        if (p.uniforms.fresh.value > 0) { add(stateScene, body, p.state, i); add(stateScene, edge, p.state, i); }
      });
      draw(scene, tile.ink, [1, 1, 1, 0]);
      if (stateScene.children.length > 0) {
        if (!tile.state) tile.state = target(STATE_SIZE, STATE_SIZE);
        draw(stateScene, tile.state, [0, 0, 0, 1]);
      } else if (tile.state) { tile.state.dispose(); tile.state = null; }
      onTile(name, { ink: tile.ink.texture, state: tile.state ? tile.state.texture : null });
    }
    return baked;
  }

  return {
    set, remove, flush, tiles,
    setDermis(rgb) { dermis.fromArray(rgb); for (const t of tiles.values()) t.dirty = true; },
    /** با تعویض بدن همه‌ی بافت‌ها از نو ساخته می‌شوند */
    reset() {
      for (const id of [...prints.keys()]) remove(id);
      for (const t of tiles.values()) { if (t.ink) t.ink.dispose(); if (t.state) t.state.dispose(); }
      tiles.clear();
    },
  };
}

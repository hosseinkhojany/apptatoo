// متریال تتو: جوهر باید بخشی از خودِ پوست باشد، نه برچسبی روی آن.
// پس همان ریزبافت، همان زبری و همان پخش زیرپوستیِ پوست را می‌گیرد و فقط albedo فرق می‌کند.
import * as THREE from 'three';
import { skinUniforms, skinChunks, getSkinDetailMap } from './skin.js?v=2';
import { TILE_METERS } from './skin-texture.js';

export const INK_PRESETS = [
  { id: 'fresh', label: 'جوهر تازه', color: 0x14161c, density: 0.92, spread: 0.20 },
  { id: 'aged', label: 'جوهر کهنه', color: 0x2b3a4d, density: 0.72, spread: 0.34 },
  { id: 'grey', label: 'سایه‌ی خاکستری', color: 0x3a3d45, density: 0.60, spread: 0.28 },
];

// یونیفرم‌های مشترک با پوست (اسلایدرهای پوست روی جوهر هم اثر بگذارند)،
// به‌جز uDetailRepeat که برای هر تتو جداست چون به اندازه‌ی دکال بستگی دارد
const SHARED = Object.keys(skinUniforms);

// آیا طرح رنگی است یا خط‌کارِ تک‌رنگ؟ خط‌کار رنگ جوهر واقعی می‌گیرد، رنگی رنگ خودش را نگه می‌دارد.
export function detectArtColor(image) {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 16;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(image, 0, 0, 16, 16);
    const d = ctx.getImageData(0, 0, 16, 16).data;
    let maxSat = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 40) continue;
      const mx = Math.max(d[i], d[i + 1], d[i + 2]);
      const mn = Math.min(d[i], d[i + 1], d[i + 2]);
      if (mx > 0) maxSat = Math.max(maxSat, (mx - mn) / mx);
    }
    return maxSat > 0.25 ? 1 : 0;
  } catch {
    return 0;
  }
}

export function createInkMaterial({ texture, renderer, skinTint, skinRoughness = 0.52, opacity = 0.9 }) {
  const detail = getSkinDetailMap(renderer);
  const preset = INK_PRESETS[0];

  const mat = new THREE.MeshStandardMaterial({
    map: texture,
    normalMap: detail, // فقط برای اینکه ماتریس TBN در شیدر ساخته شود
    transparent: true,
    opacity,
    depthWrite: false,
    // آفستِ کوچک و متعارف دکال. مقدار بزرگ (مثلاً ۱۰) عمق را چند میلی‌متر به‌سمت
    // دوربین می‌کشد و آن‌وقت تتو از پوسته‌ی مو و لباس که جلوی پوست‌اند رد می‌شود.
    // فاصله‌ی اصلی از پوست به‌صورت هندسی داده می‌شود (DECAL_LIFT در main.js).
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    roughness: skinRoughness,
    metalness: 0,
    side: THREE.FrontSide,
  });
  mat.normalScale.set(1, 1);

  const own = {
    uDetailRepeat: { value: new THREE.Vector2(4, 4) },
    uInkColor: { value: new THREE.Color(preset.color) },
    uInkDensity: { value: preset.density },
    uInkSpread: { value: preset.spread },
    uInkGamma: { value: 0.85 },
    uInkTexel: { value: new THREE.Vector2(1 / 512, 1 / 512) },
    uInkUseArtColor: { value: 0 },
    uSkinTint: { value: (skinTint || new THREE.Color(0xd3a184)).clone() },
  };
  mat.userData.uniforms = own;
  mat.userData.preset = preset.id;

  mat.onBeforeCompile = (shader) => {
    for (const k of SHARED) shader.uniforms[k] = skinUniforms[k];
    Object.assign(shader.uniforms, own);

    shader.fragmentShader = skinChunks.uniforms + /* glsl */`
      uniform vec3  uInkColor;
      uniform float uInkDensity;
      uniform float uInkSpread;
      uniform float uInkGamma;
      uniform vec2  uInkTexel;
      uniform float uInkUseArtColor;
      uniform vec3  uSkinTint;
    ` + skinChunks.decode + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      /* glsl */`
      vec4 skinDetail = texture2D( uDetailMap, vMapUv * uDetailRepeat );
      vec4 inkTexel = texture2D( map, vMapUv );
      // نرم‌کردن لبه: مرز جوهر در پوست برش تیغ نیست
      vec2 sp = uInkSpread * uInkTexel;
      float a = inkTexel.a * 0.40;
      a += 0.15 * texture2D( map, vMapUv + vec2(  sp.x, 0.0 ) ).a;
      a += 0.15 * texture2D( map, vMapUv + vec2( -sp.x, 0.0 ) ).a;
      a += 0.15 * texture2D( map, vMapUv + vec2( 0.0,  sp.y ) ).a;
      a += 0.15 * texture2D( map, vMapUv + vec2( 0.0, -sp.y ) ).a;
      a = pow( clamp( a, 0.0, 1.0 ), uInkGamma );
      vec3 art = mix( vec3( 1.0 ), inkTexel.rgb, uInkUseArtColor );
      // رنگدانه زیر لایه‌ی نازکی از اپیدرم است، پس کمی رنگ پوست در آن دیده می‌شود
      diffuseColor.rgb = mix( uSkinTint, uInkColor * art, uInkDensity );
      diffuseColor.a  *= a;`,
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
       roughnessFactor = clamp( roughnessFactor
                              + ( skinDetail.z - 0.5 ) * uRoughVar
                              + uRoughBias, 0.06, 1.0 );
       diffuseColor.rgb *= mix( 1.0, skinDetail.z + 0.5, uMicroAo );`,
    );

    // همان ریزبافت پوست روی جوهر، تا هایلایت منافذ از پوست به جوهر پیوسته ادامه پیدا کند
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      `{
         vec3 detT = decodeDetailNormal( skinDetail );
         normal = normalize( tbn * normalize( vec3( detT.xy * uDetailScale, detT.z ) ) );
       }`,
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_physical_pars_fragment>',
      '#include <lights_physical_pars_fragment>' + skinChunks.sss,
    );

    mat.userData.shader = shader;
  };
  mat.customProgramCacheKey = () => 'ink';
  return mat;
}

// تراکم منافذ روی جوهر باید با پوست یکی بماند؛ UV دکال دقیقاً به اندازه‌ی فیزیکی تتو است
export function updateInkGeometryUniforms(material, { size, aspect }) {
  const u = material.userData.uniforms;
  if (!u) return;
  u.uDetailRepeat.value.set(size / TILE_METERS, (size / (aspect || 1)) / TILE_METERS);
}

export function setInkPreset(material, presetId) {
  const p = INK_PRESETS.find((x) => x.id === presetId);
  const u = material.userData.uniforms;
  if (!p || !u) return;
  u.uInkColor.value.set(p.color);
  u.uInkDensity.value = p.density;
  u.uInkSpread.value = p.spread;
  material.userData.preset = p.id;
}

export function setInkParam(material, name, value) {
  const u = material.userData.uniforms;
  if (u && u[name]) u[name].value = value;
}

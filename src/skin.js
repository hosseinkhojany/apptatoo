// متریال پوست: رنگ پوست، ریزبافت، پخش زیرپوستی و جوهرِ داخل پوست، همه در یک شیدر.
// همه‌چیز از راه onBeforeCompile به MeshStandardMaterial تزریق می‌شود تا نقشه‌های خود مدل دست‌نخورده بماند.
import * as THREE from 'three';
import { createSkinDetailTexture, createScatterLut, TILE_METERS, LUT_MAX_CURVATURE } from './skin-texture.js?v=2';
import { toneFilter, DEFAULT_TONE } from './skin-tone.js';

export const SKIN_DEFAULTS = { detailScale: 0.35, sssStrength: 0.75, roughBias: 0 };

// یونیفرم‌های مشترک: یک شیء برای همه‌ی متریال‌های پوست، تا یک اسلایدر همه را تکان دهد
export const skinUniforms = {
  uDetailMap: { value: null },
  uScatterLut: { value: null },
  uDetailScale: { value: SKIN_DEFAULTS.detailScale },
  uSssStrength: { value: SKIN_DEFAULTS.sssStrength },
  uRoughBias: { value: SKIN_DEFAULTS.roughBias },
  uTone: { value: new THREE.Vector3(1, 1, 1) },
  uFocus: { value: 0 },
};

const flat = (r, g, b, a) => {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1, THREE.RGBAFormat);
  t.needsUpdate = true;
  return t;
};
const NO_INK = flat(255, 255, 255, 0);
const NO_STATE = flat(0, 0, 0, 255);

export function getSkinDetailMap(renderer) {
  if (!skinUniforms.uDetailMap.value) {
    const map = createSkinDetailTexture();
    if (renderer) map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    skinUniforms.uDetailMap.value = map;
    skinUniforms.uScatterLut.value = createScatterLut();
  }
  return skinUniforms.uDetailMap.value;
}

// ---------- ابزارها ----------

/** نسبت «متر بر واحد UV» برای مدل‌هایی که UV جوهر جدا ندارند */
export function estimateMetersPerUv(mesh, uv = mesh.geometry.attributes.uv) {
  const { index, attributes: { position: pos } } = mesh.geometry;
  if (!pos || !uv) return 1;
  mesh.updateWorldMatrix(true, false);
  const m = mesh.matrixWorld;
  const count = index ? index.count : pos.count;
  const step = Math.max(3, Math.floor(count / 3000) * 3); // نمونه‌برداری؛ روی مدل سنگین ارزان بماند
  const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  let world = 0;
  let area = 0;
  for (let i = 0; i + 2 < count; i += step) {
    const v = [0, 1, 2].map((k) => (index ? index.getX(i + k) : i + k));
    v.forEach((id, k) => p[k].fromBufferAttribute(pos, id).applyMatrix4(m));
    world += p[1].sub(p[0]).cross(p[2].sub(p[0])).length() * 0.5;
    const [x, y] = [v.map((id) => uv.getX(id)), v.map((id) => uv.getY(id))];
    area += Math.abs((x[1] - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (y[1] - y[0])) * 0.5;
  }
  return area < 1e-9 || world < 1e-9 ? 1 : Math.sqrt(world / area);
}

/** رنگ میانگین بافت پوست در نور خطی */
export function averageTextureColor(texture) {
  const img = texture && texture.image;
  const fallback = new THREE.Color(0xd3a184);
  if (!img || !img.width) return fallback;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1; canvas.height = 1;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    return new THREE.Color().setRGB(d[0] / 255, d[1] / 255, d[2] / 255, THREE.SRGBColorSpace);
  } catch {
    return fallback;
  }
}

const REJECT = /eye|cornea|iris|sclera|lash|brow|hair|teeth|tooth|gum|tongue|nail|cloth|shirt|pant|shoe|sock|dress|glass|lens|sportswear/i;
const ACCEPT = /skin|body|head|face|torso|arm|leg|mannequin/i;

/** تشخیص پوست از روی نام، فقط برای مدل‌های ناشناس؛ بدن‌های داروینا خودشان مشخص می‌کنند */
export function classifySkinMaterial(material, mesh) {
  if (!material || !material.isMeshStandardMaterial) return 'other';
  const name = (material.name || '') + ' ' + ((mesh && mesh.name) || '');
  if (REJECT.test(name)) return 'other';
  if (ACCEPT.test(name)) return 'skin';
  return 'maybe';
}

function toStandard(old) {
  if (old.isMeshStandardMaterial) return old;
  return new THREE.MeshStandardMaterial({
    name: old.name, color: old.color ? old.color.clone() : new THREE.Color(0xffffff),
    map: old.map || null, normalMap: old.normalMap || null, transparent: old.transparent, opacity: old.opacity,
  });
}

// ---------- شیدر ----------

const VERTEX_HEAD = /* glsl */`
  #if defined( SKIN_UV1 ) && ! defined( USE_UV1 )
    attribute vec2 uv1;
  #endif
  #ifdef SKIN_DATA
    attribute vec4 _skin;
  #endif
  #ifdef SKIN_FOCUS
    attribute float focusFade;
  #endif
  varying vec2 vInkUv;
  varying vec3 vSkinData; // خمیدگی، انسداد محیطی، تمرکز
`;

const VERTEX_BODY = /* glsl */`
  #ifdef SKIN_UV1
    vInkUv = uv1;
  #else
    vInkUv = uv;
  #endif
  vSkinData = vec3( 0.12, 1.0, 2.0 );
  #ifdef SKIN_DATA
    vSkinData.xy = _skin.xy;
  #endif
  #ifdef SKIN_FOCUS
    vSkinData.z = focusFade;
  #endif
  #include <begin_vertex>
`;

const FRAGMENT_HEAD = /* glsl */`
  uniform sampler2D uDetailMap;
  uniform sampler2D uScatterLut;
  uniform sampler2D uInkMap;
  uniform sampler2D uInkState;
  uniform float uDetailRepeat;
  uniform float uDetailScale;
  uniform float uSssStrength;
  uniform float uRoughBias;
  uniform float uFocus;
  uniform vec3 uTone;
  varying vec2 vInkUv;
  varying vec3 vSkinData;
  mat3 skinFrame( vec3 eye, vec3 n, vec2 at ) {
    vec3 q0 = dFdx( eye ); vec3 q1 = dFdy( eye );
    vec2 st0 = dFdx( at ); vec2 st1 = dFdy( at );
    vec3 q1perp = cross( q1, n ); vec3 q0perp = cross( n, q0 );
    vec3 T = q1perp * st0.x + q0perp * st1.x;
    vec3 B = q1perp * st0.y + q0perp * st1.y;
    float det = max( dot( T, T ), dot( B, B ) );
    float s = det == 0.0 ? 0.0 : inversesqrt( det );
    return mat3( T * s, B * s, n );
  }
`;

const ALBEDO = /* glsl */`
  #include <map_fragment>
  vec2 skinAt = vInkUv * uDetailRepeat;
  vec4 skinDetail = texture2D( uDetailMap, skinAt );
  // پوست یکدست نیست: لکه‌های ملایم چند سانتی‌متری و چند میلی‌متری
  float skinMottle = 0.6 * texture2D( uDetailMap, skinAt * 0.053 ).a + 0.4 * texture2D( uDetailMap, skinAt * 0.21 ).a;
  float skinCavity = ( skinDetail.b - 0.5 ) * min( 1.0, uDetailScale * 1.6 );
  vec3 dermis = diffuseColor.rgb * mix( vec3( 0.95, 0.885, 0.87 ), vec3( 1.045, 1.06, 1.06 ), skinMottle );
  vec4 ink = texture2D( uInkMap, vInkUv );
  vec4 inkState = texture2D( uInkState, vInkUv );
  vec3 inkThrough = ink.rgb * ink.rgb;
  inkThrough = mix( inkThrough, sqrt( inkThrough ), clamp( - skinCavity * 1.1, 0.0, 0.35 ) ); // ته منفذ جوهر کمتری می‌گیرد
  dermis *= mix( vec3( 1.0 ), vec3( 1.06, 0.60, 0.55 ), inkState.r );
  // uTone لایه‌ی رنگدانه‌دار پوست و بالای جوهر است
  diffuseColor.rgb = uTone * inkThrough * ( dermis + 0.24 * ink.a ) * ( 1.0 + skinCavity * 0.55 );
`;

const ROUGHNESS = /* glsl */`
  #include <roughnessmap_fragment>
  // موی کوتاه و ابرو در خود بافت نقاشی شده‌اند و مثل پوست برق نمی‌زنند
  roughnessFactor = mix( 0.92, roughnessFactor, smoothstep( 0.02, 0.12, dermis.g ) );
  roughnessFactor = clamp( roughnessFactor - skinCavity * 0.35 + ( skinMottle - 0.5 ) * 0.16 + uRoughBias - inkState.b * 0.30, 0.1, 1.0 );
`;

const NORMAL = /* glsl */`
  #include <normal_fragment_maps>
  {
    mat3 frame = skinFrame( - vViewPosition, normalize( vNormal ), vInkUv );
    vec2 relief = ( skinDetail.rg * 2.0 - 1.0 ) * uDetailScale;
    // تتوی تازه کمی برجسته است
    vec3 px = dFdx( - vViewPosition ); vec3 py = dFdy( - vViewPosition );
    vec3 rx = cross( py, normal ); vec3 ry = cross( normal, px );
    float area = dot( px, rx );
    vec3 slope = sign( area ) * ( dFdx( inkState.g ) * rx + dFdy( inkState.g ) * ry ) * 0.00035;
    normal = normalize( abs( area ) * normal - slope + abs( area ) * ( frame[0] * relief.x + frame[1] * relief.y ) );
  }
`;

// RE_Direct بازتعریف می‌شود، چون در lights_fragment_end دیگر داده‌ی تک‌تک نورها در دسترس نیست
const LIGHTING = /* glsl */`
  #include <lights_physical_pars_fragment>
  void RE_Direct_Skin( const in IncidentLight directLight, const in vec3 geometryPosition,
                       const in vec3 geometryNormal, const in vec3 geometryViewDir,
                       const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material,
                       inout ReflectedLight reflectedLight ) {
    float dotNL = dot( geometryNormal, directLight.direction );
    float lit = saturate( dotNL );
    vec3 soft = texture2D( uScatterLut, vec2( dotNL * 0.5 + 0.5, clamp( vSkinData.x * ${(250 / LUT_MAX_CURVATURE).toFixed(3)}, 0.03, 0.97 ) ) ).rgb;
    reflectedLight.directDiffuse += directLight.color * mix( vec3( lit ), soft, uSssStrength ) * BRDF_Lambert( material.diffuseColor );
    // پوست دو لایه بازتاب دارد: سطح مات و لایه‌ی نازک چربی
    PhysicalMaterial oil = material;
    oil.roughness = max( 0.09, material.roughness * 0.58 );
    reflectedLight.directSpecular += directLight.color * lit * vSkinData.y * (
      0.82 * BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material )
      #ifndef SKIN_LITE
      + 0.18 * BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, oil )
      #endif
    );
  }
  #undef  RE_Direct
  #define RE_Direct RE_Direct_Skin
`;

const SPECULAR = /* glsl */`
  #include <lights_physical_fragment>
  material.specularColor = vec3( 0.028 ); // ضریب شکست پوست ۱.۴
`;

const OCCLUSION = /* glsl */`
  #include <aomap_fragment>
  // نور داخل فرورفتگی چند بار از پوست رد می‌شود و گرم‌تر برمی‌گردد
  reflectedLight.indirectDiffuse *= pow( vec3( vSkinData.y ), vec3( 0.62, 0.88, 1.0 ) );
  reflectedLight.indirectSpecular *= vSkinData.y * vSkinData.y;
`;

/**
 * متریال پوست یک بخش بدن. متریال پایه تغییر نمی‌کند.
 * @param {THREE.Mesh} mesh
 * @param {{renderer: THREE.WebGLRenderer, lite: boolean, inkMetres?: number, ghost: {base: number, edge: number, power: number}}} opts
 */
export function createSkinMaterial(mesh, { renderer, lite, inkMetres, ghost }) {
  getSkinDetailMap(renderer);
  const base = toStandard(mesh.material);
  const mat = base.clone();
  mat.metalness = 0;
  if (!mat.roughnessMap) mat.roughness = 0.5;
  mat.side = THREE.FrontSide;
  const g = mesh.geometry.attributes;
  const hasInkUv = Boolean(mesh.userData.inkTile && g.uv1);
  const own = {
    uInkMap: { value: NO_INK },
    uInkState: { value: NO_STATE },
    uDetailRepeat: { value: (inkMetres || estimateMetersPerUv(mesh)) / TILE_METERS },
  };
  mat.defines = { ...mat.defines };
  if (hasInkUv) mat.defines.SKIN_UV1 = '';
  if (g._skin) mat.defines.SKIN_DATA = '';
  if (g.focusFade) mat.defines.SKIN_FOCUS = '';
  if (lite) mat.defines.SKIN_LITE = '';
  mat.userData.uniforms = own;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, skinUniforms, own);
    shader.vertexShader = VERTEX_HEAD + shader.vertexShader.replace('#include <begin_vertex>', VERTEX_BODY);
    const put = (chunk, code) => { shader.fragmentShader = shader.fragmentShader.replace(`#include <${chunk}>`, code); };
    put('map_fragment', ALBEDO);
    put('roughnessmap_fragment', ROUGHNESS);
    put('normal_fragment_maps', NORMAL);
    put('lights_physical_pars_fragment', LIGHTING);
    put('lights_physical_fragment', SPECULAR);
    put('aomap_fragment', OCCLUSION);
    // تمرکز روی ناحیه: بخش هدف کامل، بقیه شبح با محوشدن نرم در مرز
    put('opaque_fragment', /* glsl */`
      if ( uFocus > 0.5 ) {
        float dim = mix( ${ghost.base.toFixed(3)}, ${ghost.edge.toFixed(3)}, pow( clamp( vSkinData.z, 0.0, 1.0 ), ${ghost.power.toFixed(3)} ) );
        diffuseColor.a = mix( dim, 1.0, smoothstep( 1.0, 2.0, vSkinData.z ) );
      }
      #include <opaque_fragment>`);
    shader.fragmentShader = FRAGMENT_HEAD + shader.fragmentShader;
  };
  mat.customProgramCacheKey = () => 'darvina-skin';
  return mat;
}

/** بافت جوهر یک کاشی را به متریال‌های همان کاشی وصل می‌کند */
export function setInkMaps(material, { ink, state }) {
  const u = material.userData.uniforms;
  u.uInkMap.value = ink || NO_INK;
  u.uInkState.value = state || NO_STATE;
}

export function setSkinParam(name, value) {
  const u = skinUniforms['u' + name[0].toUpperCase() + name.slice(1)];
  if (u) u.value = value;
}

let textureMean = [0.75, 0.5, 0.36];
let toneId = DEFAULT_TONE;

/** میانگین رنگ بافت بدن فعلی؛ مبنای محاسبه‌ی رنگ پوست */
export function setSkinMean(mean) { textureMean = mean; setSkinTone(toneId); }

export function setSkinTone(id) {
  toneId = Number(id) || DEFAULT_TONE;
  skinUniforms.uTone.value.fromArray(toneFilter(toneId, textureMean));
}

export const getSkinTone = () => toneId;

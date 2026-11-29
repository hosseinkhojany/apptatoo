// وصله‌زدن به متریال پوست بدون خراب‌کردن نقشه‌های خود مدل.
// همه‌چیز از راه onBeforeCompile تزریق می‌شود تا albedo/normal اصلی GLB دست‌نخورده بماند.
import * as THREE from 'three';
import { createSkinDetailTexture, TILE_METERS } from './skin-texture.js';

export const SKIN_DEFAULTS = {
  detailScale: 0.85,
  roughVar: 0.18,
  roughBlotch: 0.10,
  roughBias: 0.0,
  microAo: 0.35,
  sssStrength: 0.55,
  sssWrap: 0.45,
  sssColor: 0x8f2f22,
};

// یونیفرم‌های مشترک: یک شیء برای همه‌ی متریال‌های پوست، تا یک اسلایدر همه را تکان دهد
// نکته: uDetailRepeat اینجا نیست — چگالی UV هر مش فرق دارد (صورت خیلی متراکم‌تر از بدن است)،
// پس هر متریال uDetailRepeat خودش را دارد.
export const skinUniforms = {
  uDetailMap: { value: null },
  uDetailScale: { value: SKIN_DEFAULTS.detailScale },
  uRoughVar: { value: SKIN_DEFAULTS.roughVar },
  uRoughBlotch: { value: SKIN_DEFAULTS.roughBlotch },
  uRoughBias: { value: SKIN_DEFAULTS.roughBias },
  uMicroAo: { value: SKIN_DEFAULTS.microAo },
  uSssStrength: { value: SKIN_DEFAULTS.sssStrength },
  uSssWrap: { value: SKIN_DEFAULTS.sssWrap },
  uSssColor: { value: new THREE.Color(SKIN_DEFAULTS.sssColor) },
};

let detailMap = null;

export function getSkinDetailMap(renderer) {
  if (!detailMap) {
    detailMap = createSkinDetailTexture({ size: 512, poreCells: 64, seed: 7 });
    if (renderer) detailMap.anisotropy = renderer.capabilities.getMaxAnisotropy();
    skinUniforms.uDetailMap.value = detailMap;
  }
  return detailMap;
}

// ---------- قطعه‌های GLSL مشترک (پوست و جوهر از همین‌ها استفاده می‌کنند) ----------
export const skinChunks = {
  // فقط xy ذخیره شده؛ z بازسازی می‌شود چون کانال B کاویتی است
  decode: /* glsl */`
    vec3 decodeDetailNormal( vec4 t ) {
      vec2 xy = t.xy * 2.0 - 1.0;
      return vec3( xy, sqrt( max( 1.0e-4, 1.0 - dot( xy, xy ) ) ) );
    }
  `,
  uniforms: /* glsl */`
    uniform sampler2D uDetailMap;
    uniform vec2  uDetailRepeat;
    uniform float uDetailScale;
    uniform float uRoughVar;
    uniform float uRoughBlotch;
    uniform float uRoughBias;
    uniform float uMicroAo;
    uniform float uSssStrength;
    uniform float uSssWrap;
    uniform vec3  uSssColor;
  `,
  // پخش زیرپوستی: RE_Direct بازتعریف می‌شود، چون در lights_fragment_end دیگر
  // داده‌ی تک‌تک نورها در دسترس نیست
  sss: /* glsl */`
    void RE_Direct_Skin( const in IncidentLight directLight, const in vec3 geometryPosition,
                         const in vec3 geometryNormal, const in vec3 geometryViewDir,
                         const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material,
                         inout ReflectedLight reflectedLight ) {
      RE_Direct_Physical( directLight, geometryPosition, geometryNormal, geometryViewDir,
                          geometryClearcoatNormal, material, reflectedLight );
      float dotNL  = dot( geometryNormal, directLight.direction );
      float wrapNL = saturate( ( dotNL + uSssWrap ) / ( 1.0 + uSssWrap ) );
      float sss    = max( 0.0, wrapNL - saturate( dotNL ) );
      reflectedLight.directDiffuse += directLight.color * material.diffuseColor
                                    * uSssColor * sss * uSssStrength;
    }
    #undef  RE_Direct
    #define RE_Direct RE_Direct_Skin
  `,
};

// ---------- ابزارها ----------

// نسبت «متر بر واحد UV» — تا تراکم منافذ روی هر مدلی از نظر فیزیکی درست دربیاید
export function estimateMetersPerUv(mesh) {
  const geo = mesh.geometry;
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  if (!pos || !uv) return 1;
  mesh.updateWorldMatrix(true, false);
  const m = mesh.matrixWorld;
  const index = geo.index;
  const count = index ? index.count : pos.count;
  const step = Math.max(3, Math.floor(count / 3000) * 3); // نمونه‌برداری؛ روی مدل سنگین ارزان بماند
  const a = new THREE.Vector3(); const b = new THREE.Vector3(); const c = new THREE.Vector3();
  const ab = new THREE.Vector3(); const ac = new THREE.Vector3(); const cr = new THREE.Vector3();
  let worldArea = 0;
  let uvArea = 0;
  for (let i = 0; i + 2 < count; i += step) {
    const i0 = index ? index.getX(i) : i;
    const i1 = index ? index.getX(i + 1) : i + 1;
    const i2 = index ? index.getX(i + 2) : i + 2;
    a.fromBufferAttribute(pos, i0).applyMatrix4(m);
    b.fromBufferAttribute(pos, i1).applyMatrix4(m);
    c.fromBufferAttribute(pos, i2).applyMatrix4(m);
    ab.subVectors(b, a); ac.subVectors(c, a);
    worldArea += cr.crossVectors(ab, ac).length() * 0.5;
    const u0 = uv.getX(i0); const v0 = uv.getY(i0);
    const u1 = uv.getX(i1); const v1 = uv.getY(i1);
    const u2 = uv.getX(i2); const v2 = uv.getY(i2);
    uvArea += Math.abs((u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0)) * 0.5;
  }
  if (uvArea < 1e-9 || worldArea < 1e-9) return 1;
  return Math.sqrt(worldArea / uvArea);
}

// رنگ میانگین بافت پوست — جوهر باید زیر همین رنگ دیده شود
export function averageTextureColor(texture) {
  const img = texture && texture.image;
  if (!img || !img.width) return new THREE.Color(0xd3a184);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    return new THREE.Color().setRGB(d[0] / 255, d[1] / 255, d[2] / 255, THREE.SRGBColorSpace);
  } catch {
    return new THREE.Color(0xd3a184);
  }
}

const REJECT = /eye|cornea|iris|sclera|lash|brow|hair|teeth|tooth|gum|tongue|nail|cloth|shirt|pant|shoe|sock|dress|glass|lens/i;
const ACCEPT = /skin|body|head|face|torso|arm|leg|mannequin/i;

export function classifySkinMaterial(material, mesh) {
  if (!material || !material.isMeshStandardMaterial) return 'other';
  const name = (material.name || '') + ' ' + ((mesh && mesh.name) || '');
  if (REJECT.test(name)) return 'other';
  if (ACCEPT.test(name)) return 'skin';
  return 'maybe';
}

// متریال‌های قدیمی (Phong/Lambert/Basic) به Standard ارتقا می‌یابند تا نقاط تزریق یکی باشد
export function upgradeToStandard(mesh) {
  const old = mesh.material;
  if (!old || old.isMeshStandardMaterial) return old;
  const next = new THREE.MeshStandardMaterial({
    name: old.name,
    color: old.color ? old.color.clone() : new THREE.Color(0xffffff),
    map: old.map || null,
    normalMap: old.normalMap || null,
    side: old.side,
    transparent: old.transparent,
    opacity: old.opacity,
    alphaTest: old.alphaTest,
    roughness: 0.6,
    metalness: 0,
  });
  if (old.normalScale && next.normalScale) next.normalScale.copy(old.normalScale);
  mesh.material = next;
  old.dispose();
  return next;
}

const patched = new Set();

// ---------- وصله‌ی اصلی ----------
export function applySkinMaterial(mesh, renderer) {
  let mat = mesh.material;
  if (Array.isArray(mat)) return { patched: false };
  mat = upgradeToStandard(mesh);
  if (!mat || !mat.isMeshStandardMaterial) return { patched: false };

  // اصلاح مقادیر پایه: GLB با metallicFactor=0.5 آمده و پوست فلز نیست
  mat.metalness = 0;
  if (!mat.roughnessMap) mat.roughness = 0.52;
  mat.envMapIntensity = 1.0;
  mat.side = THREE.FrontSide;
  if (mat.isMeshPhysicalMaterial) {
    mat.ior = 1.4;
    mat.specularIntensity = 0.5;
  }
  mesh.frustumCulled = false; // باکس مش اسکین‌شده با انیمیشن به‌روز نمی‌شود

  if (patched.has(mat)) return { patched: true, material: mat };

  const detail = getSkinDetailMap(renderer);
  const hasBaseNormal = Boolean(mat.normalMap);
  if (!hasBaseNormal) {
    // بدون normalMap، ماتریس TBN در شیدر ساخته نمی‌شود؛ با انتساب نقشه‌ی جزئیات درستش می‌کنیم
    mat.normalMap = detail;
    mat.normalScale.set(1, 1);
  }

  const metersPerUv = estimateMetersPerUv(mesh);
  const repeat = THREE.MathUtils.clamp(metersPerUv / TILE_METERS, 4, 256);
  const own = { uDetailRepeat: { value: new THREE.Vector2(repeat, repeat) } };
  mat.userData.uniforms = own;

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, skinUniforms, own);

    shader.fragmentShader = skinChunks.uniforms + skinChunks.decode + shader.fragmentShader;

    // ۱) یک‌بار نمونه‌برداری، درست بعد از map_fragment (قبل از roughnessmap و normal)
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
       vec4 skinDetail = texture2D( uDetailMap, vNormalMapUv * uDetailRepeat );`,
    );

    // ۲) شکستن یکنواختی زبری + انسداد میکروسکوپی داخل منافذ
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
       roughnessFactor = clamp( roughnessFactor
                              + ( skinDetail.z - 0.5 ) * uRoughVar
                              + ( skinDetail.w - 0.5 ) * uRoughBlotch
                              + uRoughBias, 0.06, 1.0 );
       diffuseColor.rgb *= mix( 1.0, skinDetail.z + 0.5, uMicroAo );`,
    );

    // ۳) نرمالِ جزئیات
    if (hasBaseNormal) {
      // ترکیب whiteout در فضای مماس؛ UV جزئیات فقط ضریب اسکالر UV پایه است، پس پایه یکی است
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
         {
           vec3 baseT = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
           baseT.xy *= normalScale;
           vec3 detT = decodeDetailNormal( skinDetail );
           vec3 mixedT = normalize( vec3( baseT.xy + detT.xy * uDetailScale, baseT.z * detT.z ) );
           normal = normalize( tbn * mixedT );
         }`,
      );
    } else {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `{
           vec3 detT = decodeDetailNormal( skinDetail );
           normal = normalize( tbn * normalize( vec3( detT.xy * uDetailScale, detT.z ) ) );
         }`,
      );
    }

    // ۴) پخش زیرپوستی
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_physical_pars_fragment>',
      '#include <lights_physical_pars_fragment>' + skinChunks.sss,
    );

    mat.userData.shader = shader;
  };
  // کلید کش باید بین دو حالتِ نرمال فرق کند، وگرنه سه‌جی‌اس برنامه‌ی اشتباه را دوباره استفاده می‌کند
  mat.customProgramCacheKey = () => 'skin|' + (hasBaseNormal ? 'blend' : 'native');
  mat.needsUpdate = true;
  patched.add(mat);
  return { patched: true, material: mat, metersPerUv };
}

export function setSkinParam(name, value) {
  const u = skinUniforms['u' + name[0].toUpperCase() + name.slice(1)];
  if (u) u.value = value;
}

import * as THREE from 'three';

// انتقال کلیپ از ریگ مبدأ به ریگ مقصد (retarget).
//
// ترک quaternion چرخشِ محلیِ استخوان را «جایگزین» می‌کند، نه اینکه به آن اضافه کند. پس اگر
// پوز rest دو ریگ فرق داشته باشد، کلیپ روی مدل مقصد خراب پخش می‌شود. در فایل animations.glb
// چرخش rest همه‌ی استخوان‌ها identity است، ولی در human.glb نه (مثلاً ران چپ ۱۷۶ درجه
// اختلاف دارد) — به همین دلیل پاها وارونه می‌شدند.
//
// چون نام و سلسله‌مراتب استخوان‌ها در دو ریگ یکی است، محاسبه به دو کواترنیون ثابت برای هر
// استخوان خلاصه می‌شود:
//
//   q_مقصد(b) = L(b) · q_مبدأ(b) · R(b)
//   L(b) = W_مقصد_rest(والد)⁻¹ · W_مبدأ_rest(والد)
//   R(b) = W_مبدأ_rest(b)⁻¹ · W_مقصد_rest(b)
//
// که W_rest چرخشِ جهانیِ پوز rest است، انباشته تا ریشه‌ی صحنه‌ی همان فایل (پس چرخش ۹۰ درجه‌ی
// گره Character هم در آن هست). دستگاه جهانی تنها دستگاه مشترک دو ریگ است، بنابراین R حتماً
// باید از «راست» ضرب شود؛ اگر دلتا از چپ اعمال شود در دستگاه محلیِ ریگِ مبدأ بیان می‌شود —
// دقیقاً همان چیزی که بین دو ریگ فرق دارد — و مثلاً چرخش سر به جای دوران، خم‌شدن به پهلو می‌شود.
//
// ضرب از چپ و راست در کواترنیون واحد، تبدیلِ ایزومتریک روی S³ است و با slerp جابجا می‌شود
// (و حتی علامتِ کوتاه‌ترین‌مسیر را هم عوض نمی‌کند، چون dot ثابت می‌ماند). پس نیازی به
// نمونه‌برداری مجدد نیست: فقط مقادیر کلیدفریم‌ها را تبدیل می‌کنیم و times و duration دست‌نخورده
// می‌مانند — این برای درزِ لوپِ idle_relaxed که به طول ۲.۵ ثانیه‌ی idle وابسته است لازم است.

const QUAT_SUFFIX = '.quaternion';

/**
 * چرخش جهانیِ پوز rest همه‌ی گره‌ها، نسبت به ریشه.
 * traverse ترتیب preorder دارد، پس والد همیشه قبل از فرزند دیده می‌شود.
 * @param {THREE.Object3D} root
 * @returns {Map<THREE.Object3D, THREE.Quaternion>}
 */
export function restWorldMap(root) {
  const map = new Map();
  root.traverse((node) => {
    const parent = node.parent && map.get(node.parent);
    map.set(node, parent ? parent.clone().multiply(node.quaternion) : new THREE.Quaternion());
  });
  return map;
}

// استخوان‌هایی که جهت rest آن‌ها باید با ریگ مبدأ یکی شود، و فرزندی که جهت را مشخص می‌کند
const LIMB_CHILD = [
  [/^mixamorig(Left|Right)Arm$/, 'ForeArm'], [/^mixamorig(Left|Right)ForeArm$/, 'Hand'], [/^mixamorig(Left|Right)Hand$/, 'HandMiddle1'],
  [/^mixamorig(Left|Right)UpLeg$/, 'Leg'], [/^mixamorig(Left|Right)Leg$/, 'Foot'],
  [/^mixamorig(Left|Right)Hand(Thumb|Index|Middle|Ring|Pinky)([12])$/, null],
];

/**
 * مثل restWorldMap، ولی برای ریگی که پوز rest آن A-pose است و کلیپ‌ها از ریگ T-pose می‌آیند: چرخشی را
 * برمی‌گرداند که هر عضو اگر هم‌جهتِ ریگ مبدأ می‌ایستاد می‌داشت. برای دو ریگ هم‌پوز نتیجه همان restWorldMap است.
 * @param {THREE.Object3D} srcRoot
 * @param {THREE.Object3D} dstRoot
 */
export function alignedRestMap(srcRoot, dstRoot) {
  const map = restWorldMap(dstRoot);
  srcRoot.updateMatrixWorld(true);
  dstRoot.updateMatrixWorld(true);
  const at = (root, name) => { const n = root.getObjectByName(name); return n && n.getWorldPosition(new THREE.Vector3()); };
  const turnOf = (name) => {
    for (const [re, tail] of LIMB_CHILD) {
      const m = re.exec(name);
      if (!m) continue;
      const child = tail ? 'mixamorig' + m[1] + tail : name.replace(/\d$/, String(Number(m[3]) + 1));
      const [s0, s1, d0, d1] = [at(srcRoot, name), at(srcRoot, child), at(dstRoot, name), at(dstRoot, child)];
      if (!s0 || !s1 || !d0 || !d1) return null;
      return new THREE.Quaternion().setFromUnitVectors(d1.sub(d0).normalize(), s1.sub(s0).normalize());
    }
    return null;
  };
  const turns = new Map();
  dstRoot.traverse((node) => {
    if (!node.isBone) return;
    let turn = turnOf(node.name);
    // بند آخر انگشت فرزندی ندارد و هم‌جهتِ بند قبل می‌ماند
    if (!turn && /Hand(Thumb|Index|Middle|Ring|Pinky)\d$/.test(node.name)) turn = turns.get(node.parent);
    if (!turn) return;
    turns.set(node, turn);
    map.get(node).premultiply(turn);
  });
  return map;
}

/**
 * @param {THREE.AnimationClip} clip کلیپ ریگ مبدأ
 * @param {THREE.Object3D} srcRoot ریشه‌ی صحنه‌ی فایل انیمیشن
 * @param {THREE.Object3D} dstRoot ریشه‌ی مدل مقصد
 * @param {Map<THREE.Object3D, THREE.Quaternion>} restDst خروجی restWorldMap برای مقصد
 * @returns {THREE.AnimationClip} کلیپ جدید، فقط با ترک‌های چرخش
 */
export function retargetClip(clip, srcRoot, dstRoot, restDst) {
  const restSrc = restWorldMap(srcRoot);
  const q = new THREE.Quaternion();
  const tracks = [];

  for (const track of clip.tracks) {
    if (!track.name.endsWith(QUAT_SUFFIX)) continue; // ترک position باعث جابجایی مدل می‌شود
    // مقادیر CUBICSPLINE سه‌تایی ذخیره می‌شوند (مماس ورودی/مقدار/مماس خروجی)
    if (track.values.length !== track.times.length * 4) continue;

    const boneName = track.name.slice(0, -QUAT_SUFFIX.length);
    const srcBone = srcRoot.getObjectByName(boneName);
    const dstBone = dstRoot.getObjectByName(boneName);
    if (!srcBone?.parent || !dstBone?.parent) continue; // مثلاً استخوان چشم که مقصد ندارد

    const left = restDst.get(dstBone.parent).clone().invert().multiply(restSrc.get(srcBone.parent));
    const right = restSrc.get(srcBone).clone().invert().multiply(restDst.get(dstBone));

    const values = new Float32Array(track.values.length);
    for (let i = 0; i < values.length; i += 4) {
      q.fromArray(track.values, i).premultiply(left).multiply(right).normalize().toArray(values, i);
    }
    tracks.push(new THREE.QuaternionKeyframeTrack(track.name, track.times.slice(), values));
  }

  return new THREE.AnimationClip(clip.name, clip.duration, tracks);
}

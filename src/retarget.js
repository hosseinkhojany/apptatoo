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

const SEGMENTS = [
  ['Hips', 'Head'], ['LeftShoulder', 'LeftHand'], ['RightShoulder', 'RightHand'],
  ['LeftUpLeg', 'LeftFoot'], ['RightUpLeg', 'RightFoot'], ['LeftArm', 'LeftForeArm'],
];

// retarget فقط وقتی «تغییرِ قراردادِ محور» است که پوز rest هر دو ریگ از نظر ظاهری یکی باشد.
// اگر یکی A-pose و دیگری T-pose باشد، همه‌ی کلیپ‌ها با یک انحرافِ ثابتِ ژست پخش می‌شوند که
// راحت به چشم نمی‌آید. تفاوتِ طولِ اندام‌ها مشکلی نیست و انتظار می‌رود.
export function checkBindPoseMatch(srcRoot, dstRoot, maxDeg = 12) {
  const dir = (root, a, b) => {
    const from = root.getObjectByName('mixamorig' + a);
    const to = root.getObjectByName('mixamorig' + b);
    if (!from || !to) return null;
    root.updateMatrixWorld(true);
    return to.getWorldPosition(new THREE.Vector3())
      .sub(from.getWorldPosition(new THREE.Vector3())).normalize();
  };
  for (const [a, b] of SEGMENTS) {
    const ds = dir(srcRoot, a, b);
    const dd = dir(dstRoot, a, b);
    if (!ds || !dd) continue;
    const deg = THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(ds.dot(dd), -1, 1)));
    if (deg > maxDeg) {
      console.warn(`retarget: پوز rest دو ریگ در ${a}→${b} حدود ${deg.toFixed(1)} درجه فرق دارد`);
    }
  }
}

import * as THREE from 'three';

// ساخت کلیپ «ایستادن آرام» از روی کلیپ idle موجود.
// روی هر فریمِ idle یک آفستِ چرخشیِ خیلی کوچک (سینوسی) اضافه می‌شود تا
// تنفس، تابِ ملایم ستون فقرات و جابجایی وزن روی یک پا دیده شود.

const FPS = 30;
const DURATION = 7.5;   // ۳ برابر طول idle (۲.۵ ثانیه) تا لوپ بدون پرش باشد
const BREATH = 3.75;    // ~۱۶ تنفس در دقیقه
const SWAY = 7.5;

// محورها محلیِ استخوان‌اند. برای Hips/Spine*/Neck/Head محور محلی با محور جهانی یکی است:
// x+ خم‌شدن به جلو، y+ چرخش به چپ، z+ متمایل شدن به راست.
// amp بر حسب درجه (دامنه‌ی صفر تا اوج)، phase کسری از دوره.
const OFFSETS = [
  // تنفس
  { bone: 'Spine', axis: 'x', deg: -0.35, period: BREATH, phase: 0.00 },
  { bone: 'Spine1', axis: 'x', deg: -0.55, period: BREATH, phase: 0.03 },
  { bone: 'Spine2', axis: 'x', deg: -0.70, period: BREATH, phase: 0.06 },
  { bone: 'LeftShoulder', axis: 'x', deg: -0.50, period: BREATH, phase: 0.06 },
  { bone: 'RightShoulder', axis: 'x', deg: -0.50, period: BREATH, phase: 0.06 },
  { bone: 'LeftArm', axis: 'x', deg: 0.90, period: BREATH, phase: 0.18 },
  { bone: 'RightArm', axis: 'x', deg: 0.90, period: BREATH, phase: 0.18 },
  { bone: 'LeftForeArm', axis: 'x', deg: 0.60, period: BREATH, phase: 0.24 },
  { bone: 'RightForeArm', axis: 'x', deg: 0.60, period: BREATH, phase: 0.24 },
  // جابجایی وزن؛ مجموع آفست ستون فقرات دقیقاً قرینه‌ی لگن است تا شانه‌ها تراز بمانند
  { bone: 'Hips', axis: 'z', deg: 1.20, period: SWAY, phase: 0.00 },
  { bone: 'Spine', axis: 'z', deg: -0.50, period: SWAY, phase: 0.00 },
  { bone: 'Spine1', axis: 'z', deg: -0.40, period: SWAY, phase: 0.00 },
  { bone: 'Spine2', axis: 'z', deg: -0.30, period: SWAY, phase: 0.00 },
  // چرخش آرام لگن؛ گردن و سر آن را خنثی می‌کنند تا نگاه ثابت بماند
  { bone: 'Hips', axis: 'y', deg: 0.80, period: SWAY, phase: 0.25 },
  { bone: 'Neck', axis: 'y', deg: -0.40, period: SWAY, phase: 0.25 },
  { bone: 'Head', axis: 'y', deg: -0.40, period: SWAY, phase: 0.25 },
];

// نام ترک‌ها بعد از sanitize به شکل mixamorigSpine.quaternion در می‌آید
function boneOf(trackName) {
  return trackName.replace(/\.quaternion$/, '').replace(/^mixamorig:?/, '');
}

/**
 * @param {THREE.AnimationClip} baseClip کلیپ idle (فقط ترک‌های quaternion)
 * @param {string} name نام کلیپ خروجی
 * @param {(bone: string) => boolean} [hasBone] ترک‌های بدون استخوانِ متناظر روی مدل حذف می‌شوند
 * @returns {THREE.AnimationClip}
 */
export function createRelaxedIdleClip(baseClip, name = 'idle_relaxed', hasBone = () => true) {
  const frames = Math.round(DURATION * FPS); // ۲۲۵ بازه، ۲۲۶ کلید
  const times = new Float32Array(frames + 1);
  for (let k = 0; k <= frames; k++) times[k] = k / FPS;

  const q = new THREE.Quaternion();
  const qOffset = new THREE.Quaternion();
  const axis = new THREE.Vector3();
  const tracks = [];

  // همه‌ی ترک‌ها بازنویسی می‌شوند، نه فقط استخوان‌های جدول؛ استخوانِ جاافتاده
  // بایندش را از دست می‌دهد و به پوز bind (همان T-Pose) برمی‌گردد
  for (const base of baseClip.tracks) {
    const bone = boneOf(base.name);
    if (!hasBone(bone)) continue; // مثلاً استخوان چشم که روی این مدل وجود ندارد
    const interpolant = base.createInterpolant();
    const rows = OFFSETS.filter((r) => r.bone === bone);
    const values = new Float32Array(4 * (frames + 1));

    for (let k = 0; k <= frames; k++) {
      const t = times[k];
      // resultBuffer بین فراخوانی‌ها مشترک است؛ بلافاصله کپی می‌شود
      q.fromArray(interpolant.evaluate(t % baseClip.duration));
      for (const r of rows) {
        const angle = THREE.MathUtils.degToRad(r.deg) * Math.sin(2 * Math.PI * (t / r.period + r.phase));
        axis.set(r.axis === 'x' ? 1 : 0, r.axis === 'y' ? 1 : 0, r.axis === 'z' ? 1 : 0);
        qOffset.setFromAxisAngle(axis, angle);
        q.multiply(qOffset); // base * offset ⇒ چرخش حول محور محلیِ استخوان
      }
      q.normalize().toArray(values, k * 4);
    }
    tracks.push(new THREE.QuaternionKeyframeTrack(base.name, times, values));
  }

  return new THREE.AnimationClip(name, DURATION, tracks);
}

/**
 * پاها را در کلیپ ایستادن کمی به هم نزدیک می‌کند. کلیپ منبع پاها را حدود ۹ درجه باز نگه می‌دارد که برای
 * تماشای بدن ژست غیرطبیعی است. کف پا با چرخش برعکس روی زمین صاف می‌ماند.
 * @param {THREE.AnimationClip} clip
 * @param {number} degrees
 */
export function narrowStance(clip, degrees) {
  const turn = new THREE.Quaternion();
  const q = new THREE.Quaternion();
  const axis = new THREE.Vector3(0, 0, 1);
  for (const track of clip.tracks) {
    const m = /^mixamorig(Left|Right)(UpLeg|Foot)\.quaternion$/.exec(track.name);
    if (!m) continue;
    const inward = (m[1] === 'Left' ? -1 : 1) * (m[2] === 'Foot' ? -1 : 1);
    turn.setFromAxisAngle(axis, THREE.MathUtils.degToRad(degrees * inward));
    for (let i = 0; i < track.values.length; i += 4) q.fromArray(track.values, i).premultiply(turn).toArray(track.values, i);
  }
  return clip;
}

// نورپردازی استودیویی سه‌نقطه + محیط (environment) پروسیجرال.
// افزونه‌ی RoomEnvironment در پروژه نیست، پس محیط از یک صحنه‌ی کوچک ساخته و با PMREM پخته می‌شود.
import * as THREE from 'three';

function gradientTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 2;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 64);
  g.addColorStop(0, '#3c434f');
  g.addColorStop(0.55, '#2a2f3a');
  g.addColorStop(1, '#0d0f13');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 2, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// نور سافت‌باکس: MeshBasicMaterial رنگ را مستقیم می‌نویسد و PMREM با NoToneMapping می‌پزد،
// پس مقادیر بزرگ‌تر از ۱ سالم به cubeUV می‌رسند.
function softbox(w, h, pos, rgb) {
  const mat = new THREE.MeshBasicMaterial();
  mat.color.setRGB(rgb[0], rgb[1], rgb[2]);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  mesh.position.set(pos[0], pos[1], pos[2]);
  mesh.lookAt(0, 1.2, 0);
  return mesh;
}

export function buildStudioEnvironment(renderer) {
  const envScene = new THREE.Scene();

  const shellTex = gradientTexture();
  const shell = new THREE.Mesh(
    new THREE.SphereGeometry(8, 24, 16),
    new THREE.MeshBasicMaterial({ side: THREE.BackSide, map: shellTex }),
  );
  envScene.add(shell);

  // شدت‌ها طوری تنظیم شده‌اند که پوست روشن در روشن‌ترین نقطه هم به سفیدی نسوزد
  envScene.add(softbox(3, 4, [-2.2, 2.6, 2.4], [3.4, 3.2, 2.95]));   // کلید
  envScene.add(softbox(4, 3, [2.6, 1.6, 1.8], [0.85, 0.9, 1.0]));    // پرکننده، خنک‌تر
  envScene.add(softbox(1.2, 3.5, [0.6, 2.2, -3.2], [1.9, 2.0, 2.25])); // ریم

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(6, 6),
    new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.26, 0.235, 0.22) }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.2;
  envScene.add(floor);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  envScene.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry.dispose();
    if (o.material.map) o.material.map.dispose();
    o.material.dispose();
  });
  return target.texture;
}

export function setupStudioLights(scene) {
  const hemi = new THREE.HemisphereLight(0xffffff, 0x3a3f4a, 0.14);
  scene.add(hemi);

  // کلید: از بالا-چپ-جلو، همان جهت سافت‌باکس محیط
  const key = new THREE.DirectionalLight(0xfff3e8, 2.1);
  key.position.set(-2.2, 3.4, 2.6);
  scene.add(key);
  scene.add(key.target);

  const fill = new THREE.DirectionalLight(0xcfd8ff, 0.3);
  fill.position.set(2.8, 1.6, 2.0);
  scene.add(fill);

  // ریم: خط نور روی کانتور، برای خوانده‌شدن انحنای عضله
  const rim = new THREE.DirectionalLight(0xdbe6ff, 1.1);
  rim.position.set(0.8, 2.4, -3.2);
  scene.add(rim);

  return { hemi, key, fill, rim };
}

export function fitShadowCamera(light, box) {
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const r = Math.max(size.x, size.y, size.z) * 0.62;
  light.target.position.copy(center);
  light.target.updateMatrixWorld();
  const cam = light.shadow.camera;
  cam.left = -r; cam.right = r; cam.top = r; cam.bottom = -r;
  cam.near = 0.5;
  cam.far = 14;
  cam.updateProjectionMatrix();
}

export function createShadowCatcher(box) {
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(Math.max(size.x, size.z) * 6, Math.max(size.x, size.z) * 6),
    new THREE.ShadowMaterial({ opacity: 0.35 }),
  );
  plane.rotation.x = -Math.PI / 2;
  plane.position.set(center.x, box.min.y + 0.001, center.z);
  plane.receiveShadow = true;
  return plane;
}

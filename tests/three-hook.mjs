// نگاشت import‌های مرورگر برای Node: همان کاری که importmap در index.html می‌کند.
//   node --import ./tests/three-hook.mjs --test "tests/unit/**/*.test.mjs"
import { registerHooks } from 'node:module';

const vendor = new URL('../vendor/', import.meta.url);

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'three') return nextResolve(new URL('three.module.js', vendor).href, context);
    if (specifier.startsWith('three/addons/')) {
      return nextResolve(new URL('addons/' + specifier.slice('three/addons/'.length), vendor).href, context);
    }
    return nextResolve(specifier, context);
  },
});

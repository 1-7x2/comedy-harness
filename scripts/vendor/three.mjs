// Builds public/vendor/three.min.js: Three.js and the add-ons the 3D tool uses (create_3d in lib/media), as one classic
// script that sets window.THREE, for the render page and the chat's model viewer. The add-ons sit on THREE beside the
// core (THREE.GLTFExporter, THREE.RoomEnvironment, THREE.BufferGeometryUtils.mergeGeometries...).
// From a three package already on this PC (downloaded once, with the user's OK, into a folder outside the project):
//
//   node scripts/vendor/three.mjs <the three package folder> ["C:\...\node_modules" with rolldown]
//
// Not packaged (scripts/ is ignored by the packager); its output in public/vendor/ is.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const pkg = path.resolve(process.argv[2] || '');
const nm = path.resolve(process.argv[3] || path.join(root, '..', '..', 'Comedy Notes (discontinued)', 'node_modules'));
const out = path.join(root, 'public', 'vendor');
const need = (p) => { if (!fs.existsSync(p)) throw new Error(`Missing ${p}`); return p; };
const version = JSON.parse(fs.readFileSync(need(path.join(pkg, 'package.json')), 'utf8')).version;
const jsm = (p) => JSON.stringify(need(path.join(pkg, 'examples', 'jsm', `${p}.js`)).replace(/\\/g, '/'));

// [file, names]: what the scenes are taught (skills/3d-craft) plus what the kit (lib/media/page/three-kit.js) uses.
const ADDONS = [
  ['environments/RoomEnvironment', ['RoomEnvironment']],
  ['geometries/RoundedBoxGeometry', ['RoundedBoxGeometry']],
  ['geometries/TextGeometry', ['TextGeometry']],
  ['geometries/ParametricGeometry', ['ParametricGeometry']],
  ['geometries/ConvexGeometry', ['ConvexGeometry']],
  ['geometries/DecalGeometry', ['DecalGeometry']],
  ['geometries/TeapotGeometry', ['TeapotGeometry']],
  ['loaders/FontLoader', ['FontLoader', 'Font']],
  ['loaders/GLTFLoader', ['GLTFLoader']],
  ['loaders/OBJLoader', ['OBJLoader']],
  ['loaders/STLLoader', ['STLLoader']],
  ['loaders/SVGLoader', ['SVGLoader']],
  ['loaders/HDRLoader', ['HDRLoader']],
  ['exporters/GLTFExporter', ['GLTFExporter']],
  ['exporters/STLExporter', ['STLExporter']],
  ['exporters/OBJExporter', ['OBJExporter']],
  ['postprocessing/EffectComposer', ['EffectComposer']],
  ['postprocessing/RenderPass', ['RenderPass']],
  ['postprocessing/OutputPass', ['OutputPass']],
  ['postprocessing/ShaderPass', ['ShaderPass']],
  ['postprocessing/UnrealBloomPass', ['UnrealBloomPass']],
  ['postprocessing/BokehPass', ['BokehPass']],
  ['postprocessing/GTAOPass', ['GTAOPass']],
  ['postprocessing/FilmPass', ['FilmPass']],
  ['postprocessing/OutlinePass', ['OutlinePass']],
  ['postprocessing/SMAAPass', ['SMAAPass']],
  ['effects/OutlineEffect', ['OutlineEffect']],
  ['objects/Sky', ['Sky']],
  ['objects/Reflector', ['Reflector']],
  ['objects/Lensflare', ['Lensflare', 'LensflareElement']],
  ['math/SimplexNoise', ['SimplexNoise']],
  ['math/ImprovedNoise', ['ImprovedNoise']],
  ['math/MeshSurfaceSampler', ['MeshSurfaceSampler']],
  ['lines/Line2', ['Line2']],
  ['lines/LineSegments2', ['LineSegments2']],
  ['lines/LineGeometry', ['LineGeometry']],
  ['lines/LineMaterial', ['LineMaterial']],
  ['lights/RectAreaLightUniformsLib', ['RectAreaLightUniformsLib']],
];
const NAMESPACES = [['utils/BufferGeometryUtils', 'BufferGeometryUtils'], ['utils/SkeletonUtils', 'SkeletonUtils']];

const entry = `
import * as CORE from 'three';
${ADDONS.map(([f, names]) => `import { ${names.join(', ')} } from ${jsm(f)};`).join('\n')}
${NAMESPACES.map(([f, n]) => `import * as ${n} from ${jsm(f)};`).join('\n')}
const THREE = Object.assign({}, CORE, { ${[...ADDONS.flatMap(([, n]) => n), ...NAMESPACES.map(([, n]) => n)].join(', ')} });
window.THREE = THREE;
`;
const tmp = path.join(here, '.three-entry.mjs');
fs.writeFileSync(tmp, entry);
fs.mkdirSync(out, { recursive: true });
try {
  const { build } = await import(pathToFileURL(need(path.join(nm, 'rolldown', 'dist', 'index.mjs'))).href);
  await build({
    input: tmp,
    logLevel: 'warn',
    resolve: { alias: { three: need(path.join(pkg, 'build', 'three.module.js')) } },
    output: { file: path.join(out, 'three.min.js'), format: 'iife', minify: true, banner: `/* three.js ${version} and its add-ons (MIT): see three.LICENSE.txt */` },
  });
} finally { fs.rmSync(tmp, { force: true }); }
fs.writeFileSync(path.join(out, 'three.LICENSE.txt'), `==== three.js ${version} (with its examples/jsm add-ons) ====\n${fs.readFileSync(need(path.join(pkg, 'LICENSE')), 'utf8').trim()}\n`);
console.log(`public/vendor: three.min.js ${(fs.statSync(path.join(out, 'three.min.js')).size / 1024).toFixed(0)} KB (three.js ${version}, ${ADDONS.length + NAMESPACES.length} add-ons)`);

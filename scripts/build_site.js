#!/usr/bin/env node
// Build estático de RIOLA: copiar solo los recursos declarados para el sitio.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const root = path.resolve(__dirname, '..');
const dist = path.join(root, 'dist');
const assets = path.join(root, 'assets');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'assets_manifest.json'), 'utf8'));
const files = new Set(['index.html', '_headers', 'sitemap.xml', 'robots.txt', 'favicon.png',
  'assets/Logo_riola.jpg', 'assets/Logo_riola_transparente.png']);

// Normalize line endings so content hashes match across Windows and Linux builds.
const sourceCss = Buffer.from(fs.readFileSync(path.join(root, 'styles.css'), 'utf8').replace(/\r\n/g, '\n'));
const sourceJs = Buffer.from(fs.readFileSync(path.join(root, 'app.js'), 'utf8').replace(/\r\n/g, '\n'));
const cssName = `styles.${crypto.createHash('sha256').update(sourceCss).digest('hex')}.css`;
const jsName = `app.${crypto.createHash('sha256').update(sourceJs).digest('hex')}.js`;

function replaceSingleReference(html, from, to) {
  const occurrences = html.split(from).length - 1;
  if (occurrences !== 1) throw new Error(`Se esperaba una referencia a ${from}; se encontraron ${occurrences}`);
  return html.replace(from, to);
}

function addImages(folder, names) {
  if (!Array.isArray(names)) throw new Error(`Lista inválida: ${folder}`);
  for (const name of names) {
    if (typeof name !== 'string' || name === '.' || name === '..' ||
        name.startsWith('.') || name.includes('/') || name.includes('\\') ||
        !/\.(jpe?g|png|webp)$/i.test(name)) {
      throw new Error(`Nombre de imagen no permitido: ${name}`);
    }
    files.add(`assets/${folder}/${name}`);
    files.add(`assets/${folder}/opt/${path.parse(name).name}_thumb.webp`);
  }
}

if (manifest.designs?.length !== 74 || manifest.models?.length !== 5 ||
    Object.keys(manifest.silhouettes || {}).length !== 5) {
  throw new Error('El manifiesto no contiene los 74 diseños, 5 modelos y 5 siluetas esperados');
}
addImages('Diseños_riola', manifest.designs);
addImages('Modelos_riola', manifest.models);
for (const [folder, names] of Object.entries(manifest.silhouettes)) {
  if (!/^Silueta_[a-z0-9_]+$/i.test(folder)) throw new Error(`Silueta no permitida: ${folder}`);
  addImages(`Siluetas_riola/${folder}`, names);
}

// Resolver y comprobar todos los orígenes antes de reemplazar dist.
for (const file of files) {
  const source = path.join(root, file);
  if (!source.startsWith(root + path.sep) || !fs.existsSync(source) ||
      !fs.lstatSync(source).isFile() ||
      (file.startsWith('assets/') && !source.startsWith(assets + path.sep))) {
    throw new Error(`Recurso público inválido o faltante: ${file}`);
  }
}

const stage = fs.mkdtempSync(path.join(root, '.dist-build-'));
try {
  for (const file of [...files].sort()) {
    const target = path.join(stage, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    if (file === 'index.html') {
      let html = fs.readFileSync(path.join(root, file), 'utf8');
      html = replaceSingleReference(html, 'href="styles.css"', `href="${cssName}"`);
      html = replaceSingleReference(html, 'src="app.js"', `src="${jsName}"`);
      fs.writeFileSync(target, html);
    } else {
      fs.copyFileSync(path.join(root, file), target);
    }
  }
  fs.writeFileSync(path.join(stage, cssName), sourceCss);
  fs.writeFileSync(path.join(stage, jsName), sourceJs);
  // No seguir enlaces ni borrar fuera del destino exacto del proyecto.
  if (path.resolve(dist) !== path.join(root, 'dist')) throw new Error('Destino dist inválido');
  if (fs.existsSync(dist)) {
    if (fs.lstatSync(dist).isSymbolicLink() || !fs.lstatSync(dist).isDirectory() ||
        fs.realpathSync(dist) !== dist) throw new Error('dist no es una carpeta local segura');
    fs.rmSync(dist, { recursive: true });
  }
  fs.renameSync(stage, dist);
  console.log(`dist/ listo: ${files.size + 2} archivos públicos`);
} finally {
  if (fs.existsSync(stage) && fs.realpathSync(stage).startsWith(root + path.sep)) {
    fs.rmSync(stage, { recursive: true });
  }
}

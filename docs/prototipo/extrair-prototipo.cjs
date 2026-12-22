// Extrai o pacote do protótipo: template HTML, scripts e estilos, e os recursos do manifesto.
// Uso: node extrair-prototipo.js <protótipo.html> <pasta-destino>
const fs = require("fs"), path = require("path"), zlib = require("zlib");
const [, , input, out] = process.argv;
const s = fs.readFileSync(input, "utf8");
const block = (type) => {
  const m = s.match(new RegExp(`<script type="${type.replace("/", "\\/")}">([\\s\\S]*?)<\\/script>`));
  return m ? m[1].trim() : null;
};
fs.mkdirSync(path.join(out, "recursos"), { recursive: true });

const manifest = JSON.parse(block("__bundler/manifest"));
const ext = { "image/svg+xml": "svg", "image/png": "png", "image/jpeg": "jpg", "font/otf": "otf", "font/ttf": "ttf", "font/woff2": "woff2", "font/woff": "woff", "application/javascript": "js", "text/javascript": "js", "text/css": "css", "application/x-font-opentype": "otf", "application/vnd.ms-opentype": "otf" };
const index = [];
for (const [uuid, r] of Object.entries(manifest)) {
  let data = Buffer.from(r.data, "base64");
  if (r.compressed) data = zlib.gunzipSync(data);
  const e = ext[r.mime] || "bin";
  const file = `${uuid}.${e}`;
  fs.writeFileSync(path.join(out, "recursos", file), data);
  index.push({ uuid, mime: r.mime, compressed: !!r.compressed, bytes: data.length, file: `recursos/${file}` });
}

let template = JSON.parse(block("__bundler/template"));
// liga as referências por UUID aos ficheiros extraídos, para o HTML abrir localmente
for (const r of index) template = template.split(r.uuid).join(r.file);
fs.writeFileSync(path.join(out, "prototipo.html"), template);

// separa os blocos <script> e <style> inline para leitura
const scripts = [...template.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)].filter((m) => m[2].trim());
scripts.forEach((m, i) => fs.writeFileSync(path.join(out, `script-${i + 1}.${/x-dc|jsx|babel/.test(m[1]) ? "jsx" : "js"}`), `// atributos: ${m[1].trim()}\n${m[2]}`));
const styles = [...template.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)];
styles.forEach((m, i) => fs.writeFileSync(path.join(out, `estilo-${i + 1}.css`), m[1].replace(/src: url\("recursos[^"]*"\)/g, (x) => x)));

fs.writeFileSync(path.join(out, "manifesto.json"), JSON.stringify({ externos: JSON.parse(block("__bundler/ext_resources")), recursos: index }, null, 2));
console.log(`recursos: ${index.length}`, index.map((r) => `${r.mime} ${r.bytes}`).join(" | "));
console.log(`template: ${template.length} chars, scripts: ${scripts.length}, estilos: ${styles.length}`);

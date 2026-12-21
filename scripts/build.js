'use strict';

const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const dist = path.join(root, 'dist');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const escapeScript = (text) => text.replace(/<\/script/gi, '<\\/script');

function buildHtml() {
  let html = read('index.source.html');
  html = html.replace('<!-- EDUITQAN_HOME -->', () => read('src/home.html'));
  html = html.replace('<link href="src/home.css" rel="stylesheet"/>', () => `<style id="eduitqan-home-styles">${read('src/home.css')}</style>`);
  html = html.replace(
    '<link href="src/styles.css" rel="stylesheet"/>',
    () => `<style id="eduitqan-styles">\n${read('src/styles.css')}\n</style>`
  );
  html = html.replace(
    '<script src="src/vendor/jszip.min.js"></script>',
    '<script src="vendor/jszip.min.js"></script>'
  );
  for (const file of ['src/core.js', 'src/seed.js', 'src/backend.js', 'src/i18n-ar.js', 'src/i18n.js', 'src/visuals.js', 'src/home.js', 'src/app.js']) {
    html = html.replace(
      `<script src="${file}"></script>`,
      // Function replacement: source code may contain `$'`/`$``, which String.replace would expand.
      () => `<script data-source="${file}">\n${escapeScript(read(file))}\n</script>`
    );
  }
  const banner = `<!--\n  EduItqan deployment bundle.\n  Editable source: index.source.html + src/*.js + src/styles.css\n  The DOCX template remains a normal binary file under templates/.\n  No Base64 Word template is embedded here.\n-->\n`;
  return html.replace('<!DOCTYPE html>\n', `<!DOCTYPE html>\n${banner}`);
}

const html = require('./browser-policy')(buildHtml());
fs.writeFileSync(path.join(root, 'index.html'), html);
fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });
fs.writeFileSync(path.join(dist, 'index.html'), html);

const copy = (from, to = from) => {
  const source = path.join(root, from);
  const target = path.join(dist, to);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(source, target);
};

copy('robots.txt');
for (const dir of ['brand', 'photos']) {
  for (const file of fs.readdirSync(path.join(root, 'assets', dir))) copy(`assets/${dir}/${file}`);
}
copy('vendor/jszip.min.js');
copy('templates/Course_Report_Placeholder.docx');
for (const file of fs.readdirSync(path.join(root, 'assets/fonts'))) copy(`assets/fonts/${file}`);

console.log('Built resilient deployment: dist/index.html has inline EduItqan CSS/app code; vendor + DOCX stay separate.');

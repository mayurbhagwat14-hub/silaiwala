// Conversion fixup: on the web a <span>/<p> may hold icons, images and `block` spans. A native <Text>
// cannot lay those out, so such <Txt> elements (and empty decorative ones) become <Box>.
// usage: node scripts/inlinefix.js <file>…
const fs = require('fs');
const parser = require('@babel/parser');
const attr = (el, n) => el.openingElement.attributes.find((a) => a.name && a.name.name === n);
for (const file of process.argv.slice(2)) {
  let src = fs.readFileSync(file, 'utf8');
  const cls = (el) => { const a = attr(el, 'className'); return a ? src.slice(a.start, a.end) : ''; };
  const ast = parser.parse(src, { sourceType: 'module', plugins: ['jsx'] });
  const edits = [];
  const walk = (n, found) => { // found: direct JSX children of the enclosing element
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { n.forEach((c) => walk(c, found)); return; }
    if (n.type === 'JSXElement') {
      const kids = [];
      walk(n.openingElement.attributes, []);
      walk(n.children, kids);
      const name = n.openingElement.name.name;
      let box = name !== 'Txt';
      if (name === 'Txt') {
        const hasContent = n.children.some((c) => (c.type === 'JSXText' ? c.value.trim() : true));
        if ((!hasContent && cls(n)) || kids.some((k) => k.box || /["'`\s](block|flex|truncate|w-full)["'`\s]/.test(k.cls))) {
          box = true;
          edits.push(n.openingElement.name);
          if (n.closingElement) edits.push(n.closingElement.name);
        }
      }
      found.push({ box, cls: cls(n) });
      return;
    }
    for (const k in n) if (!['loc', 'start', 'end', 'leadingComments', 'trailingComments'].includes(k)) walk(n[k], found);
  };
  walk(ast.program, []);
  edits.sort((a, b) => b.start - a.start).forEach((e) => { src = `${src.slice(0, e.start)}Box${src.slice(e.end)}`; });
  fs.writeFileSync(file, src);
  console.log(`${file}: ${edits.length} tags`);
}

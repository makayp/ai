import assert from 'node:assert/strict';
import test from 'node:test';
import { codeSections } from '../lib/code-sections';

test('streaming a long file only changes the last section and preserves source and numbering', () => {
  const source = Array.from({ length: 1205 }, (_, i) => i % 10 ? `const n = ${i};` : '').join('\r\n');
  const before = codeSections(source, 'typescript');
  const after = codeSections(source + '\n\n// final line\n', 'typescript');
  assert.deepEqual(before.slice(0, -1), after.slice(0, before.length - 1));
  assert.equal(after.map(section => section.code).join('\n'), source + '\n\n// final line\n');
  let nextLine = 1;
  for (const section of after) {
    assert.equal(section.start, nextLine);
    const length = section.code.split('\n').length;
    assert.ok(length <= 12);
    nextLine += length;
  }
});

test('website sections use embedded languages and return to markup at closing tags', () => {
  const html = '<html>\n<style>\nbody {}\n</style>\n<script type="module">\nconst x = 1;\n</script>\n</html>';
  const sections = codeSections(html, 'html');
  assert.deepEqual(sections.map(s => s.language), ['html', 'css', 'html', 'javascript', 'html']);
  assert.deepEqual(sections.map(s => s.start), [1, 3, 4, 6, 7]);
  assert.equal(sections.map(s => s.code).join('\n'), html);
  assert.equal(codeSections(html, 'text').length, 1);
});

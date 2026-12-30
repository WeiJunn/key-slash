import assert from 'node:assert/strict';
import test from 'node:test';

import { rewritePublicAssetPaths } from './rewrite-public-paths.mjs';

test('rewrites quoted root asset paths', () => {
  const input = [
    'const doubleQuoted = "/assets/hero.png";',
    "const singleQuoted = '/sprites/goblin.png';",
    'const templateQuoted = `/assets/background.png`;',
  ].join('\n');

  const expected = [
    'const doubleQuoted = "assets/hero.png";',
    "const singleQuoted = 'sprites/goblin.png';",
    'const templateQuoted = `assets/background.png`;',
  ].join('\n');

  assert.equal(rewritePublicAssetPaths(input), expected);
});

test('rewrites unquoted CSS url() paths, including leading whitespace', () => {
  const input = [
    '.hero { background: url(/assets/hero.png); }',
    '.enemy { background: url(/sprites/goblin.png); }',
    '.spaced { background: url( /assets/space.png); }',
    '.wide { background: url(  /sprites/wide.png  ); }',
  ].join('\n');

  const expected = [
    '.hero { background: url(assets/hero.png); }',
    '.enemy { background: url(sprites/goblin.png); }',
    '.spaced { background: url( assets/space.png); }',
    '.wide { background: url(  sprites/wide.png  ); }',
  ].join('\n');

  assert.equal(rewritePublicAssetPaths(input), expected);
});

test('leaves absolute URLs unchanged', () => {
  const input = [
    'const a = "https://example.com/assets/hero.png";',
    "const b = 'http://example.com/sprites/goblin.png';",
    '.a { background: url(https://example.com/assets/hero.png); }',
    '.b { background: url(http://example.com/sprites/goblin.png); }',
    '.c { background: url( "https://example.com/assets/hero.png" ); }',
    'const c = https://example.com/assets/hero.png;',
  ].join('\n');

  assert.equal(rewritePublicAssetPaths(input), input);
});

test('rewrites only root-relative paths in mixed content', () => {
  const input =
    '.ok { background: url(/assets/hero.png); }\n' +
    '.remote { background: url(https://example.com/assets/hero.png); }\n' +
    'const local = "/sprites/goblin.png";\n' +
    'const remote = "https://example.com/sprites/goblin.png";';

  const expected =
    '.ok { background: url(assets/hero.png); }\n' +
    '.remote { background: url(https://example.com/assets/hero.png); }\n' +
    'const local = "sprites/goblin.png";\n' +
    'const remote = "https://example.com/sprites/goblin.png";';

  assert.equal(rewritePublicAssetPaths(input), expected);
});

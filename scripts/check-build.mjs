import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
const paths = await readdir('dist', { recursive: true })
assert.ok(paths.includes('index.html'))
assert.ok(!paths.some(path => /deploy\.(html|js)$/.test(path)), 'Local deployment helper must stay outside the public build')
for (const path of paths.filter(path => /\.(js|html)$/.test(path))) {
  const content = await readFile(`dist/${path}`, 'utf8')
  assert.ok(!content.includes('__fieldnotesQA'), 'Mock provider must not ship in public output')
  assert.ok(!content.includes('fieldnotes-local-qa.invalid'), 'Mock RPC must not ship in public output')
}
console.log('PASS: public build excludes deployment helper and local QA provider')

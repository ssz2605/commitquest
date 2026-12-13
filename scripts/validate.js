import { loadContent } from '../src/content-loader.js'

try {
  const content = loadContent()
  for (const [type, records] of Object.entries(content)) {
    console.log(`  OK  ${type}: ${records.length} records`)
  }
  console.log('\nAll content files valid.')
} catch (error) {
  if (error.name !== 'ContentValidationError') throw error
  for (const issue of error.errors) console.error(`FAIL  ${issue}`)
  console.error(`\n${error.errors.length} validation error(s) found.`)
  process.exitCode = 1
}

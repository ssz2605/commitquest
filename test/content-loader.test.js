import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { CONTENT_MINIMUMS, ContentValidationError, loadContent } from '../src/content-loader.js'

const schemasDir = fileURLToPath(new URL('../data/schemas', import.meta.url))
const roots = []

function fixture(records = {}) {
  const root = mkdtempSync(join(tmpdir(), 'commitquest-content-'))
  roots.push(root)
  for (const type of ['monsters', 'items', 'achievements', 'classes', 'quests']) {
    const directory = join(root, type)
    mkdirSync(directory)
    for (const [filename, value] of Object.entries(records[type] ?? {})) {
      writeFileSync(join(directory, filename), typeof value === 'string' ? value : JSON.stringify(value))
    }
  }
  return root
}

function validContent(overrides = {}) {
  const content = {
    monsters: { 'fixture-monster.json': { name: 'Fixture Monster', description: 'A test monster.', difficulty: 'easy', hp: 10, attack: 2, xp_reward: 5 } },
    items: { 'fixture-item.json': { id: 'fixture-item', name: 'Fixture Item', description: 'A test item.', rarity: 'common', stat_bonus: {} } },
    achievements: { 'fixture-achievement.json': { name: 'Fixture Achievement', description: 'A test achievement.', trigger: { event: 'commit', count: 1 }, xp_reward: 5, item_reward: 'fixture-item' } },
    classes: { 'fixture-class.json': { name: 'Fixture Class', description: 'A test class.', primary_stat: 'int', stat_bonus: {}, file_patterns: ['.py'], pattern_ids: ['python'] } },
    quests: {
      'fixture-quest.json': { name: 'Fixture Quest', description: 'A test quest.', prerequisites: ['second-quest'] },
      'second-quest.json': { name: 'Second Quest', description: 'Another quest.', period: 'weekly' },
    },
  }
  for (const [type, records] of Object.entries(overrides)) {
    content[type] = { ...content[type], ...records }
  }
  return content
}

function loadFixture(records, options = {}) {
  return loadContent({ dataDir: fixture(records), schemasDir, enforceMinimums: false, ...options })
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

test('loads valid content, generates filename IDs, and preserves explicit IDs and legacy fields', () => {
  const content = loadFixture(validContent())
  assert.equal(content.monsters[0].id, 'fixture-monster')
  assert.equal(content.items[0].id, 'fixture-item')
  assert.equal(content.items[0].name, 'Fixture Item')
  assert.deepEqual(content.items[0].stat_bonus, {})
  assert.equal(content.achievements[0].item_reward, 'fixture-item')
  assert.equal(content.quests[1].period, 'weekly')
})

test('aggregates schema failures with filename, content type, ID, and property path', () => {
  const records = validContent({
    monsters: {
      'broken-beast.json': {
        id: 'broken-beast',
        name: 'Broken Beast',
        description: 'Invalid difficulty and health.',
        difficulty: 'impossible',
        hp: 0,
        xp_reward: 5,
      },
    },
  })

  assert.throws(() => loadFixture(records), error => {
    assert.ok(error instanceof ContentValidationError)
    assert.ok(error.errors.some(issue => issue.includes('broken-beast.json (monsters, id="broken-beast") /difficulty')))
    assert.ok(error.errors.some(issue => issue.includes('/hp')))
    assert.ok(error.errors.some(issue => issue.includes('/attack')))
    return true
  })
})

test('rejects malformed and duplicate IDs', () => {
  const malformed = validContent({
    items: {
      'bad-id.json': { ...validContent().items['fixture-item.json'], id: '../escape' },
    },
  })
  assert.throws(() => loadFixture(malformed), error =>
    error instanceof ContentValidationError &&
    error.errors.some(issue => issue.includes('/id') && issue.includes('bad-id.json')))

  const nullId = validContent({
    items: {
      'null-id.json': { ...validContent().items['fixture-item.json'], id: null },
    },
  })
  assert.throws(() => loadFixture(nullId), error =>
    error instanceof ContentValidationError &&
    error.errors.some(issue => issue.includes('/id') && issue.includes('id=null')))

  const duplicate = validContent({
    quests: {
      'fixture-item.json': { id: 'fixture-item', name: 'Duplicate', description: 'Duplicate ID.' },
    },
  })
  assert.throws(() => loadFixture(duplicate), error =>
    error instanceof ContentValidationError && error.errors.some(issue => issue.includes('duplicates ID from items/fixture-item.json')))
})

test('rejects symbolic links instead of reading content outside the category directory', () => {
  const root = fixture(validContent())
  const outsideFile = join(root, 'outside.json')
  writeFileSync(outsideFile, JSON.stringify(validContent().monsters['fixture-monster.json']))
  symlinkSync(outsideFile, join(root, 'monsters', 'linked-monster.json'))

  assert.throws(() => loadContent({ dataDir: root, schemasDir, enforceMinimums: false }), error =>
    error instanceof ContentValidationError && error.errors.some(issue =>
      issue.includes('linked-monster.json') && issue.includes('regular file inside its category directory')))
})

test('reports missing content directories', () => {
  const root = fixture(validContent())
  rmSync(join(root, 'quests'), { recursive: true })

  assert.throws(() => loadContent({ dataDir: root, schemasDir, enforceMinimums: false }), error =>
    error instanceof ContentValidationError &&
    error.errors.some(issue => issue.includes('quests (quests) /: cannot access content directory')))
})

test('validates monster drops, achievement rewards, quest prerequisites, and class patterns', () => {
  const records = validContent({
    monsters: {
      'fixture-monster.json': { ...validContent().monsters['fixture-monster.json'], drop: 'missing-item' },
    },
    achievements: {
      'fixture-achievement.json': { ...validContent().achievements['fixture-achievement.json'], item_reward: 'missing-item' },
    },
    classes: {
      'fixture-class.json': { ...validContent().classes['fixture-class.json'], pattern_ids: ['not-a-pattern', 'constructor'], file_patterns: ['.unknown'] },
    },
    quests: {
      'fixture-quest.json': { ...validContent().quests['fixture-quest.json'], prerequisites: ['missing-quest'] },
    },
  })

  assert.throws(() => loadFixture(records), error => {
    assert.ok(error instanceof ContentValidationError)
    for (const path of ['/drop', '/item_reward', '/prerequisites', '/pattern_ids', '/file_patterns']) {
      assert.ok(error.errors.some(issue => issue.includes(path)), `expected a ${path} error`)
    }
    return true
  })
})

test('rejects references that collide between another record ID and display name', () => {
  const records = validContent({
    items: {
      'collision-item.json': { id: 'collision-item', name: 'fixture-item', description: 'Ambiguous item.', rarity: 'common', stat_bonus: {} },
    },
    achievements: {
      'fixture-achievement.json': { ...validContent().achievements['fixture-achievement.json'], item_reward: 'Fixture Item' },
    },
    monsters: {
      'fixture-monster.json': { ...validContent().monsters['fixture-monster.json'], drop: 'fixture-item' },
    },
    quests: {
      'second-quest.json': { ...validContent().quests['second-quest.json'], prerequisites: ['fixture-quest'] },
      'collision-quest.json': { id: 'collision-quest', name: 'fixture-quest', description: 'Ambiguous quest.' },
    },
  })

  assert.throws(() => loadFixture(records), error => {
    assert.ok(error instanceof ContentValidationError)
    assert.ok(error.errors.some(issue => issue.includes('ambiguous item "fixture-item"')))
    assert.ok(error.errors.some(issue => issue.includes('ambiguous quest "fixture-quest"')))
    return true
  })
})

test('preserves legacy name-based references', () => {
  const records = validContent({
    items: {
      'legacy-item.json': { name: 'Legacy Item', description: 'Legacy content.', rarity: 'common', stat_bonus: {} },
    },
    monsters: {
      'legacy-monster.json': { ...validContent().monsters['fixture-monster.json'], drop: 'Legacy Item' },
    },
    achievements: {
      'legacy-achievement.json': { ...validContent().achievements['fixture-achievement.json'], item_reward: 'Legacy Item' },
    },
    quests: {
      'legacy-prerequisite.json': { name: 'Legacy Prerequisite', description: 'Legacy quest.' },
      'legacy-quest.json': { name: 'Legacy Quest', description: 'Uses a name reference.', prerequisites: ['Legacy Prerequisite'] },
    },
  })
  const content = loadFixture(records)
  assert.equal(content.monsters.find(record => record.id === 'legacy-monster').drop, 'Legacy Item')
  assert.equal(content.achievements.find(record => record.id === 'legacy-achievement').item_reward, 'Legacy Item')
  assert.deepEqual(content.quests.find(record => record.id === 'legacy-quest').prerequisites, ['Legacy Prerequisite'])
})

test('loads the repository content and enforces the requested minimum counts', () => {
  const content = loadContent()
  for (const [type, minimum] of Object.entries(CONTENT_MINIMUMS)) {
    assert.ok(content[type].length >= minimum, `${type} should have at least ${minimum} records`)
  }
})

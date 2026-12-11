import { constants, closeSync, fstatSync, lstatSync, openSync, readFileSync, readdirSync, realpathSync } from 'node:fs'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import Ajv from 'ajv'

const CONTENT_TYPES = ['monsters', 'items', 'achievements', 'classes', 'quests']
const MINIMUMS = {
  monsters: 10,
  items: 10,
  achievements: 10,
  classes: 4,
  quests: 12,
}

const PATTERNS = {
  python: '.py',
  java: '.java',
  go: '.go',
  ruby: '.rb',
  rust: '.rs',
  sql: '.sql',
  html: '.html',
  css: '.css',
  scss: '.scss',
  javascript: '.js',
  jsx: '.jsx',
  typescript: '.ts',
  tsx: '.tsx',
  vue: '.vue',
  svelte: '.svelte',
  yaml: '.yml',
  'yaml-long': '.yaml',
  terraform: '.tf',
  shell: '.sh',
  toml: '.toml',
  json: '.json',
  dockerfile: 'Dockerfile',
}
const KNOWN_FILE_PATTERNS = new Set([...Object.values(PATTERNS), '.dockerfile'])
const DEFAULT_DATA_DIR = fileURLToPath(new URL('../data', import.meta.url))
const DEFAULT_SCHEMAS_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../data/schemas')
const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const SCHEMA_FILES = {
  monsters: 'monster.schema.json',
  items: 'item.schema.json',
  achievements: 'achievement.schema.json',
  classes: 'class.schema.json',
  quests: 'quest.schema.json',
}

export class ContentValidationError extends Error {
  constructor(errors) {
    super(`Content validation failed with ${errors.length} error(s):\n${errors.join('\n')}`)
    this.name = 'ContentValidationError'
    this.errors = errors
  }
}

function isWithin(parent, candidate) {
  const path = relative(parent, candidate)
  return path === '' || (path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path))
}

function loadSchema(schemasDir, type) {
  const schemaPath = resolve(schemasDir, SCHEMA_FILES[type])
  const schemaRoot = realpathSync(schemasDir)
  const resolvedSchemaPath = realpathSync(schemaPath)
  if (!isWithin(schemaRoot, resolvedSchemaPath)) {
    throw new Error(`Schema path escapes schema directory: ${schemaPath}`)
  }
  return JSON.parse(readFileSync(resolvedSchemaPath, 'utf8'))
}

function describeError(file, type, id, path, message) {
  const identity = id !== undefined ? `, id=${JSON.stringify(id)}` : ''
  return `${file} (${type}${identity}) ${path || '/'}: ${message}`
}

function schemaIssuePath(issue) {
  const instancePath = issue.instancePath || ''
  const property = issue.keyword === 'required'
    ? issue.params?.missingProperty
    : issue.keyword === 'additionalProperties'
      ? issue.params?.additionalProperty
      : undefined
  if (!property) return instancePath || '/'
  const escapedProperty = String(property).replaceAll('~', '~0').replaceAll('/', '~1')
  return `${instancePath}/${escapedProperty}`
}

function getId(data, filename, file, type, errors) {
  const hasExplicitId = data !== null && typeof data === 'object' && Object.hasOwn(data, 'id')
  const id = hasExplicitId ? data.id : filename.slice(0, -'.json'.length)
  if (typeof id !== 'string' || !ID_PATTERN.test(id) || id.length > 80) {
    errors.push(describeError(file, type, data?.id, '/id', 'must be a lowercase kebab-case ID (max 80 characters)'))
    return undefined
  }
  return id
}

function indexByReference(records) {
  const references = new Map()
  for (const record of records) {
    for (const reference of new Set([record.id, record.name])) {
      if (!references.has(reference)) references.set(reference, new Set())
      references.get(reference).add(record)
    }
  }
  return references
}

function validateReference(references, value, targetType, source, errors) {
  const matches = references.get(value)
  if (!matches) {
    errors.push(describeError(source.file, source.type, source.id, source.path, `references unknown ${targetType} ${JSON.stringify(value)}`))
  } else if (matches.size > 1) {
    const ids = [...matches].map(record => record.id).sort()
    errors.push(describeError(source.file, source.type, source.id, source.path, `references ambiguous ${targetType} ${JSON.stringify(value)}; matches IDs ${JSON.stringify(ids)}`))
  }
}

function readContentFile(candidatePath, actualDirectory) {
  const pathStat = lstatSync(candidatePath)
  const resolvedPath = realpathSync(candidatePath)
  if (!isWithin(actualDirectory, resolvedPath) || pathStat.isSymbolicLink() || !pathStat.isFile()) {
    throw new Error('content file must be a regular file inside its category directory')
  }
  if (typeof constants.O_NOFOLLOW !== 'number') {
    throw new Error('filesystem does not support no-follow file access')
  }

  const descriptor = openSync(resolvedPath, constants.O_RDONLY | constants.O_NOFOLLOW)
  try {
    const descriptorStat = fstatSync(descriptor)
    if (
      !descriptorStat.isFile() ||
      descriptorStat.dev !== pathStat.dev ||
      descriptorStat.ino !== pathStat.ino
    ) {
      throw new Error('content file changed during validation')
    }
    return readFileSync(descriptor, 'utf8')
  } finally {
    closeSync(descriptor)
  }
}

function loadType({ type, root, validator, errors }) {
  const directory = resolve(root, type)
  let actualDirectory
  try {
    const directoryStat = lstatSync(directory)
    if (directoryStat.isSymbolicLink() || !directoryStat.isDirectory()) {
      errors.push(describeError(type, type, undefined, '/', 'content directory must be a regular directory'))
      return []
    }
    actualDirectory = realpathSync(directory)
    if (!isWithin(root, actualDirectory)) {
      errors.push(describeError(type, type, undefined, '/', 'content directory resolves outside data directory'))
      return []
    }
  } catch (error) {
    errors.push(describeError(type, type, undefined, '/', `cannot access content directory: ${error.message}`))
    return []
  }

  const records = []
  let entries
  try {
    entries = readdirSync(actualDirectory, { withFileTypes: true })
  } catch (error) {
    errors.push(describeError(type, type, undefined, '/', `cannot read content directory: ${error.message}`))
    return records
  }

  for (const entry of entries.filter(({ name }) => name.endsWith('.json')).sort((a, b) => a.name.localeCompare(b.name))) {
    const candidatePath = resolve(actualDirectory, entry.name)
    if (!isWithin(actualDirectory, candidatePath) || entry.isSymbolicLink() || !entry.isFile()) {
      errors.push(describeError(entry.name, type, undefined, '/', 'content file must be a regular file inside its category directory'))
      continue
    }

    let source
    try {
      source = readContentFile(candidatePath, actualDirectory)
    } catch (error) {
      errors.push(describeError(entry.name, type, undefined, '/', `cannot safely access content file: ${error.message}`))
      continue
    }

    let data
    try {
      data = JSON.parse(source)
    } catch (error) {
      errors.push(describeError(entry.name, type, undefined, '/', `invalid JSON: ${error.message}`))
      continue
    }

    const id = getId(data, entry.name, entry.name, type, errors)
    const valid = validator(data)
    for (const issue of validator.errors ?? []) {
      const path = schemaIssuePath(issue)
      errors.push(describeError(entry.name, type, id, path, issue.message))
    }
    if (!valid || !id) continue
    records.push({ ...data, id, _contentFile: entry.name })
  }
  return records
}

function validateReferences(content, errors) {
  const itemRefs = indexByReference(content.items)
  const questRefs = indexByReference(content.quests)

  for (const monster of content.monsters) {
    if (monster.drop !== undefined) {
      validateReference(itemRefs, monster.drop, 'item', {
        file: monster._contentFile,
        type: 'monsters',
        id: monster.id,
        path: '/drop',
      }, errors)
    }
  }
  for (const achievement of content.achievements) {
    if (achievement.item_reward !== undefined) {
      validateReference(itemRefs, achievement.item_reward, 'item', {
        file: achievement._contentFile,
        type: 'achievements',
        id: achievement.id,
        path: '/item_reward',
      }, errors)
    }
  }
  for (const quest of content.quests) {
    for (const [index, prerequisite] of (quest.prerequisites ?? []).entries()) {
      validateReference(questRefs, prerequisite, 'quest', {
        file: quest._contentFile,
        type: 'quests',
        id: quest.id,
        path: `/prerequisites/${index}`,
      }, errors)
    }
  }
  for (const characterClass of content.classes) {
    for (const [index, patternId] of (characterClass.pattern_ids ?? []).entries()) {
      if (!Object.hasOwn(PATTERNS, patternId)) {
        errors.push(describeError(characterClass._contentFile, 'classes', characterClass.id, `/pattern_ids/${index}`, `references unknown pattern ${JSON.stringify(patternId)}`))
      }
    }
    for (const [index, filePattern] of (characterClass.file_patterns ?? []).entries()) {
      if (!KNOWN_FILE_PATTERNS.has(filePattern)) {
        errors.push(describeError(characterClass._contentFile, 'classes', characterClass.id, `/file_patterns/${index}`, `references unknown file pattern ${JSON.stringify(filePattern)}`))
      }
    }
  }
}

export function loadContent({
  dataDir = DEFAULT_DATA_DIR,
  schemasDir = DEFAULT_SCHEMAS_DIR,
  enforceMinimums = true,
} = {}) {
  const errors = []
  let root
  try {
    root = realpathSync(resolve(dataDir))
  } catch (error) {
    throw new ContentValidationError([`data (/): cannot access data directory: ${error.message}`])
  }

  const ajv = new Ajv({ allErrors: true, strict: false })
  const validators = {}
  for (const type of CONTENT_TYPES) {
    try {
      validators[type] = ajv.compile(loadSchema(schemasDir, type))
    } catch (error) {
      errors.push(describeError(`${type}.schema.json`, 'schemas', undefined, '/', `cannot load schema: ${error.message}`))
    }
  }

  if (Object.keys(validators).length !== CONTENT_TYPES.length) {
    throw new ContentValidationError(errors)
  }

  const content = {}
  const allIds = new Map()
  for (const type of CONTENT_TYPES) {
    content[type] = loadType({ type, root, validator: validators[type], errors })
    for (const record of content[type]) {
      if (allIds.has(record.id)) {
        const previous = allIds.get(record.id)
        errors.push(describeError(record._contentFile, type, record.id, '/id', `duplicates ID from ${previous.type}/${previous.file}`))
      } else {
        allIds.set(record.id, { type, file: record._contentFile })
      }
    }
    if (enforceMinimums && content[type].length < MINIMUMS[type]) {
      errors.push(describeError(type, type, undefined, '/', `requires at least ${MINIMUMS[type]} records; found ${content[type].length}`))
    }
  }

  validateReferences(content, errors)
  for (const records of Object.values(content)) {
    for (const record of records) delete record._contentFile
  }
  if (errors.length) throw new ContentValidationError(errors)
  return content
}

export const CONTENT_MINIMUMS = Object.freeze({ ...MINIMUMS })
export const FILE_PATTERN_IDS = Object.freeze({ ...PATTERNS })

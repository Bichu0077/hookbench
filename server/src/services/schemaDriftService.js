/**
 * Returns a deterministic primitive/container type name for any JSON value.
 */
export function getJsonType(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  const primitive = typeof value;
  if (primitive === 'string' || primitive === 'number' || primitive === 'boolean') {
    return primitive;
  }
  if (primitive === 'object') return 'object';
  return 'unknown';
}

function mergeTypeSignature(existing, incoming) {
  if (!existing) return incoming;
  if (existing === incoming) return existing;
  const parts = new Set([...existing.split(' | '), ...incoming.split(' | ')]);
  return Array.from(parts).sort().join(' | ');
}

function walkValue(value, path, schemaMap) {
  const valueType = getJsonType(value);

  if (path) {
    schemaMap[path] = mergeTypeSignature(schemaMap[path], valueType);
  }

  if (valueType === 'object') {
    const keys = Object.keys(value).sort();
    for (const key of keys) {
      const nextPath = path ? `${path}.${key}` : key;
      walkValue(value[key], nextPath, schemaMap);
    }
    return;
  }

  if (valueType === 'array') {
    const itemPath = path ? `${path}[]` : '[]';
    for (const item of value) {
      const itemType = getJsonType(item);
      if (itemType === 'object') {
        const keys = Object.keys(item).sort();
        if (keys.length === 0) {
          schemaMap[itemPath] = mergeTypeSignature(schemaMap[itemPath], 'object');
        } else {
          schemaMap[itemPath] = mergeTypeSignature(schemaMap[itemPath], 'object');
          for (const key of keys) {
            walkValue(item[key], `${itemPath}.${key}`, schemaMap);
          }
        }
      } else {
        walkValue(item, itemPath, schemaMap);
      }
    }
  }
}

/**
 * Recursively infers a flat deterministic map of field paths to JSON types.
 * Example: { "data": "object", "data.object.amount": "number", "data.object.items[].sku": "string" }
 */
export function inferSchema(payload) {
  if (payload === undefined) {
    return {};
  }

  const schemaMap = {};
  const rootType = getJsonType(payload);

  if (rootType === 'object' || rootType === 'array') {
    walkValue(payload, '', schemaMap);
  } else {
    schemaMap.$root = rootType;
  }

  const sortedSchema = {};
  for (const key of Object.keys(schemaMap).sort()) {
    sortedSchema[key] = schemaMap[key];
  }
  return sortedSchema;
}

/**
 * Computes structural differences between a baseline schema map and a candidate schema map.
 * Returns diffs sorted deterministically by field path.
 */
export function diffSchemas(baselineSchema, incomingSchema) {
  const base = baselineSchema && typeof baselineSchema === 'object' ? baselineSchema : {};
  const next = incomingSchema && typeof incomingSchema === 'object' ? incomingSchema : {};

  const allPaths = Array.from(new Set([...Object.keys(base), ...Object.keys(next)])).sort();
  const diffs = [];

  for (const path of allPaths) {
    const inBase = Object.prototype.hasOwnProperty.call(base, path);
    const inNext = Object.prototype.hasOwnProperty.call(next, path);

    if (!inBase && inNext) {
      diffs.push({
        path,
        changeType: 'added',
        expectedType: null,
        actualType: next[path],
      });
    } else if (inBase && !inNext) {
      diffs.push({
        path,
        changeType: 'removed',
        expectedType: base[path],
        actualType: null,
      });
    } else if (base[path] !== next[path]) {
      diffs.push({
        path,
        changeType: 'type_changed',
        expectedType: base[path],
        actualType: next[path],
      });
    }
  }

  return diffs;
}

/**
 * Evaluates an incoming parsed JSON payload against an endpoint's baseline schema.
 */
export function evaluateDrift(baselineSchema, parsedBody) {
  if (parsedBody === null || parsedBody === undefined) {
    return {
      driftStatus: 'non_json',
      driftDiffs: [],
      inferredSchema: null,
    };
  }

  const inferredSchema = inferSchema(parsedBody);

  if (!baselineSchema || typeof baselineSchema !== 'object' || Object.keys(baselineSchema).length === 0) {
    return {
      driftStatus: 'baseline',
      driftDiffs: [],
      inferredSchema,
      shouldInitializeBaseline: true,
    };
  }

  const driftDiffs = diffSchemas(baselineSchema, inferredSchema);
  return {
    driftStatus: driftDiffs.length > 0 ? 'drifted' : 'clean',
    driftDiffs,
    inferredSchema,
    shouldInitializeBaseline: false,
  };
}

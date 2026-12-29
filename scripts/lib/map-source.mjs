// Reading a station's configuration and its map files from the source checkout.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { parseDmm } from './dmm.mjs';

/**
 * The folders that can hold station configurations, in order of preference.
 * tgstation moved them from _maps/ to _maps/map_jsons/; a checkout has one or
 * the other, and both layouts stay supported because older revisions are still
 * converted (pinned sources, the base side of a map diff).
 */
export const STATION_CONFIG_DIRS = ['_maps/map_jsons', '_maps'];

/** The IDs (JSON basenames) of every station configuration in the source checkout. */
export function listStationIds(root) {
  if (!existsSync(`${root}/_maps`)) throw new Error('Source is missing _maps/');
  const ids = new Set();
  for (const dir of STATION_CONFIG_DIRS) {
    if (!existsSync(`${root}/${dir}`)) continue;
    for (const entry of readdirSync(`${root}/${dir}`, { withFileTypes: true }))
      if (entry.isFile() && entry.name.endsWith('.json')) ids.add(entry.name.slice(0, -5));
  }
  return [...ids].sort();
}

/**
 * The repository path of a station's configuration. A station that exists in
 * neither folder gets its path in the preferred one, so errors name that.
 */
export function stationConfigPath(root, id) {
  const paths = STATION_CONFIG_DIRS.map((dir) => `${dir}/${id}.json`);
  return paths.find((file) => existsSync(`${root}/${file}`)) || paths[0];
}

/** The upstream station configuration, from whichever folder holds it. */
export function readStationConfig(root, id) {
  return JSON.parse(readFileSync(`${root}/${stationConfigPath(root, id)}`));
}

/** Whether a configuration describes a station map (and not, say, an away mission). */
export function isStationConfig(config) {
  return !!(config.map_path && config.map_file);
}

/** The map files of a station, relative to its map_path. */
export function stationMapFiles(config) {
  return Array.isArray(config.map_file) ? config.map_file : [config.map_file];
}

/**
 * Parses every map file of a station into one map. Files are stacked along
 * z in order, and dictionary keys are prefixed with the file index so the
 * files never collide.
 */
export function loadStationMap(root, config) {
  const merged = { dictionary: new Map(), cells: [], levels: [], width: 0, height: 0 };
  let zOffset = 0;
  for (const [fileIndex, file] of stationMapFiles(config).entries()) {
    const map = parseDmm(readFileSync(`${root}/_maps/${config.map_path}/${file}`, 'utf8'));
    for (const [key, atoms] of map.dictionary) merged.dictionary.set(`${fileIndex}:${key}`, atoms);
    for (const cell of map.cells)
      merged.cells.push({ ...cell, key: `${fileIndex}:${cell.key}`, z: cell.z + zOffset });
    merged.levels.push(...map.levels.map((z) => z + zOffset));
    zOffset += Math.max(...map.levels);
    merged.width = Math.max(merged.width, map.width);
    merged.height = Math.max(merged.height, map.height);
  }
  return merged;
}

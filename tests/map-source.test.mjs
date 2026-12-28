import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { listStationIds, readStationConfig, stationConfigPath } from '../scripts/lib/map-source.mjs';
import { availableMapIds, selectMapIds } from '../scripts/lib/export-context.mjs';

/** A source checkout holding the given files, removed again after the callback. */
function withSource(files, callback) {
  const root = mkdtempSync(path.join(tmpdir(), 'splurt-map-source-'));
  try {
    for (const [file, content] of Object.entries(files)) {
      mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
      writeFileSync(path.join(root, file), typeof content === 'string' ? content : JSON.stringify(content));
    }
    callback(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
const station = (name) => ({ map_name: name, map_path: `map_files/${name}`, map_file: `${name}.dmm` });

test('station configurations are found in _maps/map_jsons, where tgstation keeps them now', () => {
  withSource(
    {
      '_maps/map_jsons/metastation.json': station('MetaStation'),
      '_maps/map_jsons/boxstation.json': station('BoxStation'),
      // Disabled upstream by renaming; not a configuration.
      '_maps/map_jsons/pubbystation.json.splurt_remove': station('PubbyStation'),
      '_maps/map_files/MetaStation/MetaStation.dmm': '',
      '_maps/_basemap.dm': '',
    },
    (root) => {
      assert.deepEqual(listStationIds(root), ['boxstation', 'metastation']);
      assert.deepEqual(availableMapIds(root), ['boxstation', 'metastation']);
      assert.equal(stationConfigPath(root, 'metastation'), '_maps/map_jsons/metastation.json');
      assert.equal(readStationConfig(root, 'metastation').map_name, 'MetaStation');
      assert.deepEqual(
        selectMapIds({ maps: 'all', excludeMaps: ['boxstation'] }, [], availableMapIds(root)),
        ['metastation'],
      );
    },
  );
});

test('station configurations directly in _maps, the older layout, are still found', () => {
  withSource(
    { '_maps/metastation.json': station('MetaStation'), '_maps/shuttles/readme.json': {} },
    (root) => {
      assert.deepEqual(listStationIds(root), ['metastation']);
      assert.equal(stationConfigPath(root, 'metastation'), '_maps/metastation.json');
      assert.equal(readStationConfig(root, 'metastation').map_name, 'MetaStation');
    },
  );
});

test('a station present in both folders is listed once and read from _maps/map_jsons', () => {
  withSource(
    {
      '_maps/map_jsons/metastation.json': station('New'),
      '_maps/metastation.json': station('Old'),
      '_maps/icebox.json': station('IceBox'),
    },
    (root) => {
      assert.deepEqual(listStationIds(root), ['icebox', 'metastation']);
      assert.equal(readStationConfig(root, 'metastation').map_name, 'New');
      assert.equal(stationConfigPath(root, 'icebox'), '_maps/icebox.json');
    },
  );
});

test('a missing station or a missing _maps folder is reported, not treated as an empty list', () => {
  withSource({ '_maps/map_jsons/metastation.json': station('MetaStation') }, (root) => {
    assert.equal(stationConfigPath(root, 'nowhere'), '_maps/map_jsons/nowhere.json');
    assert.throws(() => readStationConfig(root, 'nowhere'), /ENOENT/);
  });
  withSource({ 'README.md': 'no maps' }, (root) => {
    assert.throws(() => listStationIds(root), /Source is missing _maps\//);
  });
});

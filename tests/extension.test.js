import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { renderTemplate, validateTemplate } from '../src/shared/template-engine.js';
import {
  deduplicateCreators,
  formatReportCsv,
  computeWindowQuotaState,
  isWindowQuotaReached,
  formatRemainingCooldown,
} from '../src/shared/storage.js';
import { DEFAULT_FILTER_SCHEMA } from '../src/shared/constants.js';

test('manifest.json is valid Manifest V3 and references existing files', () => {
  const root = process.cwd();
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));

  assert.equal(manifest.manifest_version, 3);
  assert.ok(manifest.host_permissions.includes('https://seller-id.tokopedia.com/*'));
  assert.ok(fs.existsSync(path.join(root, manifest.action.default_popup)));
  assert.ok(fs.existsSync(path.join(root, manifest.background.service_worker)));

  for (const iconPath of Object.values(manifest.icons)) {
    assert.ok(fs.existsSync(path.join(root, iconPath)), `Missing icon: ${iconPath}`);
  }
  for (const cs of manifest.content_scripts) {
    for (const jsFile of cs.js) {
      assert.ok(fs.existsSync(path.join(root, jsFile)), `Missing content script: ${jsFile}`);
    }
  }
});

test('renderTemplate substitutes dynamic creator placeholders cleanly', () => {
  const tpl = 'Halo {{nama_kreator}} (@{{username}}), ID: {{creator_id}}!';
  const out = renderTemplate(tpl, {
    username: '@budi_shop',
    display_name: 'Budi Santoso',
    creator_id: '789012',
  });
  assert.equal(out, 'Halo Budi Santoso (@budi_shop), ID: 789012!');
});

test('renderTemplate resolves spintax variations naturally', () => {
  const tpl = '{Halo|Hai|Permisi} Kak {{nama_kreator}}!';
  const out = renderTemplate(tpl, { display_name: 'Sari' });
  assert.match(out, /^(Halo|Hai|Permisi) Kak Sari!$/);
});

test('validateTemplate rejects empty name or content', () => {
  assert.equal(validateTemplate({ name: '', content: 'Hi' }).valid, false);
  assert.equal(validateTemplate({ name: 'Promo', content: '   ' }).valid, false);
  assert.equal(validateTemplate({ name: 'Promo', content: 'Halo Kak' }).valid, true);
});

test('deduplicateCreators removes duplicates and respects maxLimit', () => {
  const input = [
    { username: '@kreatorA', display_name: 'A' },
    { username: 'kreatorA', display_name: 'A dup' },
    { username: '@kreatorB', display_name: 'B' },
    { creator_id: '999', display_name: 'C' },
    { creator_id: '999', display_name: 'C dup' },
    { username: '@kreatorD', display_name: 'D' },
  ];

  const result = deduplicateCreators(input, 3);
  assert.equal(result.length, 3);
  assert.deepEqual(
    result.map((r) => r.display_name),
    ['A', 'B', 'C']
  );

  const nameOnly = deduplicateCreators([
    { username: '', creator_id: '', display_name: 'Toko Satu' },
    { username: '', creator_id: '', display_name: 'toko satu' },
    { username: '', creator_id: '', display_name: 'Toko Dua' },
  ]);
  assert.equal(nameOnly.length, 2);
});

test('formatReportCsv escapes commas and quotes properly', () => {
  const csv = formatReportCsv({
    results: [
      {
        username: 'user1',
        display_name: 'Nama, "Keren"',
        creator_id: '123',
        success: true,
        reason: 'Terkirim via Chat IM',
        timestamp: 1700000000000,
      },
    ],
  });
  const lines = csv.split('\n');
  assert.equal(lines.length, 2);
  assert.ok(lines[1].includes('"Nama, ""Keren"""'));
  assert.ok(lines[1].includes('BERHASIL'));
});

test('DEFAULT_FILTER_SCHEMA includes Kreator, Pengikut, Performa, and Umum tabs', () => {
  const tabIds = DEFAULT_FILTER_SCHEMA.tabs.map((t) => t.id);
  assert.deepEqual(tabIds, ['kreator', 'pengikut', 'performa', 'umum']);
});

test('computeWindowQuotaState enforces 2-hour cooldown window and resets after expiry', () => {
  const start = 1700000000000;
  const oneHourLater = start + 60 * 60 * 1000;
  const twoHoursLater = start + 2 * 60 * 60 * 1000;

  const active = computeWindowQuotaState({ windowStartMs: start, sent: 100 }, 2, oneHourLater);
  assert.equal(active.expired, false);
  assert.equal(isWindowQuotaReached(active, 100), true);
  assert.equal(formatRemainingCooldown(active.remainingCooldownMs), '1j 0m');

  const reset = computeWindowQuotaState({ windowStartMs: start, sent: 100 }, 2, twoHoursLater);
  assert.equal(reset.expired, true);
  assert.equal(reset.sent, 0);
  assert.equal(isWindowQuotaReached(reset, 100), false);
});

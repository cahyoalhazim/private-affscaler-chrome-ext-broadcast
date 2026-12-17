/**
 * Renders a broadcast template by resolving optional {a|b|c} spintax variations
 * and substituting dynamic placeholders: {{username}}, {{nama_kreator}}, {{display_name}}, {{creator_id}}.
 */
export function renderTemplate(templateText, creator = {}) {
  if (!templateText || typeof templateText !== 'string') return '';

  // Resolve lightweight spintax {Halo|Hai|Permisi} for natural message variation
  const varied = templateText.replace(/\{([^{}|]+\|[^{}]+)\}/g, (_match, group) => {
    const options = group.split('|').map((s) => s.trim()).filter(Boolean);
    if (options.length === 0) return '';
    return options[Math.floor(Math.random() * options.length)];
  });

  const username = (creator.username || '').replace(/^@/, '').trim();
  const displayName = (creator.display_name || username || 'Kak').trim();
  const creatorId = (creator.creator_id || '').trim();

  const replacements = {
    username,
    nama_kreator: displayName,
    display_name: displayName,
    creator_id: creatorId,
  };

  return varied.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (match, key) => {
    const normalizedKey = key.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(replacements, normalizedKey)) {
      return replacements[normalizedKey];
    }
    return match;
  });
}

/**
 * Validates that a template has non-empty name and body.
 */
export function validateTemplate(template) {
  const errors = [];
  if (!template?.name?.trim()) {
    errors.push('Nama template wajib diisi.');
  }
  if (!template?.content?.trim()) {
    errors.push('Isi pesan template tidak boleh kosong.');
  }
  return {
    valid: errors.length === 0,
    errors,
  };
}

'use strict';
const { createHash } = require('node:crypto');

// Compute the hashes from the exact assembled script bytes the browser will parse.
module.exports = function protectHtml(html) {
  const scripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)];
  if (!scripts.length) throw new Error('No inline scripts found in the application build');
  const hashes = scripts.map(([, source]) =>
    `'sha256-${createHash('sha256').update(source.replace(/\r\n?/g, '\n')).digest('base64')}'`);
  const policy = [
    "default-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "object-src 'none'",
    "script-src 'self' " + hashes.join(' '),
    "script-src-attr 'none'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self' https://bzqtgcopnnscvacynybl.supabase.co"
  ].join('; ');
  return html.replace('<meta charset="utf-8"/>',
    `<meta charset="utf-8"/>\n<meta name="referrer" content="no-referrer"/>\n<meta http-equiv="Content-Security-Policy" content="${policy}"/>`);
};

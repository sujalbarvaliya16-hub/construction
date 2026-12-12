// CSV export (downloadCSV): BOM, RFC-4180 quoting, CRLF rows and filename.
// downloadCSV builds a Blob, creates an <a>, clicks it and schedules a revoke.
// We shim the browser pieces, capture the Blob, and inspect its text.
import test from 'node:test';
import assert from 'node:assert/strict';
import { downloadCSV } from '../../src/utils/export.js';

test('downloadCSV writes BOM + RFC-4180 CSV with CRLF line endings', async () => {
  const orig = {
    document: globalThis.document,
    URL: globalThis.URL,
    setTimeout: globalThis.setTimeout,
  };
  const hadDocument = Object.prototype.hasOwnProperty.call(globalThis, 'document');

  const captured = {};
  globalThis.document = {
    createElement: (tag) => {
      captured.tag = tag;
      return {
        get href() { return captured.href; },
        set href(v) { captured.href = v; },
        set download(v) { captured.filename = v; },
        click() { captured.clicked = true; },
      };
    },
  };
  globalThis.URL = {
    createObjectURL: (blob) => { captured.blob = blob; return 'blob:mock'; },
    revokeObjectURL: (url) => { captured.revoked = url; },
  };
  let scheduled = null;
  globalThis.setTimeout = (fn, ms) => { scheduled = { fn, ms }; return 0; };

  try {
    downloadCSV(
      [
        ['name', 'note'],
        ['A,b', 'line1\nline2'],
        ['ગુજરાતી', 'he said "hi"'],
      ],
      'report_2026.csv'
    );
  } finally {
    // Restore the real timer right away so node:test's own scheduling is untouched.
    globalThis.setTimeout = orig.setTimeout;
  }

  try {
    assert.equal(captured.tag, 'a', 'export must create an <a> element');
    assert.equal(captured.filename, 'report_2026.csv', 'anchor must carry the requested filename');
    assert.ok(captured.clicked, 'download anchor must be clicked');
    assert.equal(captured.href, 'blob:mock', 'anchor href must come from URL.createObjectURL');

    const bytes = new Uint8Array(await captured.blob.arrayBuffer());
    // Blob.text() strips a leading BOM during UTF-8 decoding, so check raw bytes.
    assert.deepEqual([...bytes.slice(0, 3)], [0xef, 0xbb, 0xbf], 'CSV must start with the UTF-8 BOM');
    const body = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes.subarray(3));

    // RFC-4180 / RFC-4180-ish quoting.
    assert.ok(body.includes('"A,b"'), 'commas must trigger quoting');
    assert.ok(body.includes('"line1\nline2"'), 'newlines inside a field must trigger quoting');
    assert.ok(body.includes('"he said ""hi"""'), 'embedded quotes must be doubled');
    assert.ok(body.includes('ગુજરાતી'), 'Gujarati text must be preserved');
    assert.ok(body.includes('name,note\r\n'), 'rows must be joined with CRLF');
    assert.equal(body.split('\r\n').length, 3, 'three rows should produce two CRLF separators');

    // The scheduled tail should revoke the object URL after a delay.
    assert.ok(scheduled, 'a deferred revoke should be scheduled');
    assert.equal(scheduled.ms, 1000);
    scheduled.fn();
    assert.equal(captured.revoked, 'blob:mock', 'scheduled callback must revoke the object URL');
  } finally {
    if (hadDocument) globalThis.document = orig.document; else delete globalThis.document;
    globalThis.URL = orig.URL;
    globalThis.setTimeout = orig.setTimeout;
  }
});

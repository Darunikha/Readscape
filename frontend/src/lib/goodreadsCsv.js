/** Parses CSV text (quoted fields, doubled quotes, newlines inside quotes). */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  const src = text.replace(/^﻿/, '');
  for (let i = 0; i < src.length; i += 1) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { field += '"'; i += 1; } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"' && field === '') quoted = true;
    else if (c === '"' && field === '=') { field = ''; quoted = true; } // Goodreads writes ISBNs as ="123"
    else if (c === ',') { row.push(field); field = ''; } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i += 1;
      row.push(field); field = '';
      if (row.some((f) => f !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f !== '')) rows.push(row);
  return rows;
}

/** Turns a Goodreads library export into the rows Readscape imports. */
export function readGoodreads(text) {
  const [header, ...lines] = parseCsv(text);
  const index = Object.fromEntries((header || []).map((name, i) => [name.trim().toLowerCase(), i]));
  if (index.title === undefined || index['exclusive shelf'] === undefined) {
    throw new Error('That doesn’t look like a Goodreads export. It should be the CSV from “Export Library”.');
  }
  return lines.map((line) => {
    const get = (name) => (line[index[name]] ?? '').trim();
    return {
      title: get('title'),
      author: get('author'),
      isbn13: get('isbn13').replace(/[="]/g, ''),
      isbn10: get('isbn').replace(/[="]/g, ''),
      rating: Number(get('my rating')) || 0,
      review: get('my review'),
      spoiler: /true|yes|spoiler/i.test(get('spoiler')),
      shelf: get('exclusive shelf'),
      shelves: get('bookshelves').split(',').map((s) => s.trim()).filter(Boolean),
      dateRead: get('date read'),
      dateAdded: get('date added'),
      pages: Number(get('number of pages')) || null,
      readCount: Number(get('read count')) || 0,
      publisher: get('publisher'),
      year: Number(get('year published')) || null,
    };
  }).filter((r) => r.title);
}

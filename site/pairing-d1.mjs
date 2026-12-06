const readState = 'SELECT revision, payload FROM pairing_state WHERE owner = ?';
const insertState = 'INSERT INTO pairing_state (owner, revision, payload) VALUES (?, 1, ?) ON CONFLICT(owner) DO NOTHING';
const replaceState = 'UPDATE pairing_state SET revision = revision + 1, payload = ? WHERE owner = ? AND revision = ?';

export function createD1Store(db) {
  return {
    async transact(owner, update) {
      // Each conditional write is atomic on the primary, including across isolates.
      for (let attempt = 0; attempt < 8; attempt++) {
        const row = await db.prepare(readState).bind(owner).first();
        const current = row ? JSON.parse(row.payload) : { pairing: null, device: null };
        const { state, result } = update(current);
        if (state === current) return result;
        const payload = JSON.stringify(state);
        const change = row
          ? await db.prepare(replaceState).bind(payload, owner, row.revision).run()
          : await db.prepare(insertState).bind(owner, payload).run();
        if (change.meta.changes === 1) return result;
      }
      throw new Error('storage_contention');
    },
  };
}

export function createD1RateLimiter(db, clock = Date.now) {
  return async (route, limit) => {
    const window = Math.floor(clock() / 60_000);
    const result = await db.prepare(`
      INSERT INTO pairing_rate_limit (route, window, attempts) VALUES (?, ?, 1)
      ON CONFLICT(route) DO UPDATE SET
        window = excluded.window,
        attempts = CASE WHEN pairing_rate_limit.window = excluded.window THEN attempts + 1 ELSE 1 END
      WHERE pairing_rate_limit.window != excluded.window OR attempts < ?
    `).bind(route, window, limit).run();
    return result.meta.changes === 1;
  };
}

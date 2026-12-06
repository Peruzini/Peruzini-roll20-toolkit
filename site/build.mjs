import { copyFile, mkdir } from 'node:fs/promises';

const outputDirectory = new URL('../dist/server/', import.meta.url);
await mkdir(outputDirectory, { recursive: true });
await copyFile(new URL('status-worker.mjs', import.meta.url), new URL('index.js', outputDirectory));
for (const module of ['pairing-core.mjs', 'pairing-routes.mjs', 'pairing-d1.mjs', 'pairing-panel.mjs', 'command-channel.mjs', 'command-routes.mjs', 'edit-contract.mjs', 'read-selection.mjs', 'batch-contract.mjs', 'npc-build-contract.mjs', 'npc-group-contract.mjs']) {
  await copyFile(new URL(module, import.meta.url), new URL(module, outputDirectory));
}

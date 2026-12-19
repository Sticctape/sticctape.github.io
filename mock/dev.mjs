#!/usr/bin/env node
// Runs the mock API and `astro dev` together, pointed at each other. Ctrl+C stops both.
import { spawn } from 'node:child_process';

const PORT = process.env.MOCK_PORT || '8787';
const kids = [
  spawn(process.execPath, ['mock/server.mjs', '--port', PORT], { stdio: 'inherit' }),
  spawn('npx', ['astro', 'dev'], {
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env, PUBLIC_API_BASE: `http://localhost:${PORT}/api/v2` },
  }),
];
const stop = () => { for (const k of kids) k.kill(); process.exit(); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
for (const k of kids) k.on('exit', stop);

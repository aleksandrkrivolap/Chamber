import {readFileSync} from 'node:fs';
import {rustCore} from './core.js';

export const core=rustCore(new WebAssembly.Module(readFileSync(new URL('./core.wasm',import.meta.url))));

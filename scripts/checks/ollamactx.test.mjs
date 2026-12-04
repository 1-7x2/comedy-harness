// Checks for lib/ollamactx.js: each local model's context window on this PC (run: node --test scripts/checks).
import test from 'node:test';
import assert from 'node:assert/strict';
import { kvBytesPerToken, parseOllamaLog, fitWindow, CTX_FLOOR, CTX_SPILL_CAP } from '../../lib/ollamactx.js';

const GiB = 2 ** 30;
// gemma4:e4b's /api/show (the fields that matter). Ollama logged its long-context cache as 256 MiB for 16,384 tokens
// over 4 layers: 16 KiB a token.
const GEMMA_E4B = {
  'general.architecture': 'gemma4', 'gemma4.block_count': 42, 'gemma4.attention.head_count': 8, 'gemma4.attention.head_count_kv': 2,
  'gemma4.attention.key_length': 512, 'gemma4.attention.value_length': 512, 'gemma4.attention.sliding_window': 512,
  'gemma4.attention.shared_kv_layers': 18, 'gemma4.embedding_length': 2560,
  'gemma4.attention.sliding_window_pattern': Array.from({ length: 42 }, (_, i) => i % 6 !== 5),
};
// qwen2.5:3b: no sliding window, head size from the embedding (2048 / 16 = 128).
const QWEN_3B = { 'general.architecture': 'qwen2', 'qwen2.block_count': 36, 'qwen2.attention.head_count': 16, 'qwen2.attention.head_count_kv': 2, 'qwen2.embedding_length': 2048 };

test('KV cache per token matches what Ollama logged', () => {
  assert.equal(kvBytesPerToken(GEMMA_E4B), 16384);
  assert.equal(kvBytesPerToken(QWEN_3B), 36 * 2 * (128 + 128) * 2);
  assert.equal(kvBytesPerToken(QWEN_3B, 'q8_0'), Math.round(36 * 2 * 256 * 1.0625));
  assert.equal(kvBytesPerToken({}), null);
  assert.equal(kvBytesPerToken({ 'general.architecture': 'x' }), null);
});

test("Ollama's log: its GPU report, its own default window and the slider's value", () => {
  const log = [
    'time=2026-11-20T22:18:03 level=INFO source=routes.go:2474 msg="server config" env="map[OLLAMA_CONTEXT_LENGTH:4096 OLLAMA_KV_CACHE_TYPE: OLLAMA_FLASH_ATTENTION:false]"',
    'time=2026-11-20T22:18:11 level=INFO source=types.go:42 msg="inference compute" id=0 filter_id=0 library=CUDA compute=8.9 name=CUDA0 description="NVIDIA GeForce RTX 4050 Laptop GPU" libdirs=ollama,cuda_v13 driver=13.4 pci_id=0000:01:00.0 type=discrete total="6.0 GiB" available="5.0 GiB"',
    'time=2026-11-20T22:18:11 level=INFO source=routes.go:2586 msg="vram-based default context" total_vram="6.0 GiB" default_num_ctx=4096',
    'msg="inference compute" id=cpu library=cpu total="31.6 GiB" available="16.0 GiB"',
    // With OLLAMA_IGPU_ENABLE=1, the laptop's Intel UHD shows up with the shared system RAM as its memory.
    'msg="inference compute" id=1 filter_id=1 library=Vulkan compute=0.0 name=Vulkan0 description="Intel(R) UHD Graphics" type=iGPU total="15.8 GiB" available="12.0 GiB"',
  ].join('\n');
  const r = parseOllamaLog(log);
  assert.equal(r.gpus.length, 1); // the CPU line is not a GPU, and the integrated GPU's "memory" is shared RAM
  assert.equal(r.gpus[0].name, 'NVIDIA GeForce RTX 4050 Laptop GPU');
  assert.equal(r.gpus[0].total, 6 * GiB);
  assert.equal(r.defaultCtx, 4096);
  assert.equal(r.envCtx, 4096);
  assert.equal(r.kvType, '');
});

test('a model that fills the GPU keeps 32k (what this laptop always ran), never under the agent floor', () => {
  const e4b = fitWindow({ vramTotal: 6 * GiB, ramTotal: 31.6 * GiB, weights: 6.13 * GiB, perToken: 16384, modelMax: 131072, ollamaCtx: 4096 });
  assert.equal(e4b.auto, CTX_SPILL_CAP);
  assert.equal(e4b.where, 'split');
  const tiny = fitWindow({ vramTotal: 0, ramTotal: 8 * GiB, weights: 4.4 * GiB, perToken: 57344, modelMax: 32768 });
  assert.equal(tiny.auto, CTX_FLOOR); // 8 GB of RAM, no GPU: the floor, not 32k
  assert.equal(tiny.where, 'cpu');
});

test('room on the GPU gives a bigger window, up to the model\'s own limit', () => {
  const big = fitWindow({ vramTotal: 24 * GiB, ramTotal: 64 * GiB, weights: 6.13 * GiB, perToken: 16384, modelMax: 131072 });
  assert.equal(big.auto, 131072);
  assert.equal(big.where, 'gpu');
  assert.equal(big.by, 'model');
  const small = fitWindow({ vramTotal: 6 * GiB, ramTotal: 31.6 * GiB, weights: 1.8 * GiB, perToken: 36864, modelMax: 32768 });
  assert.equal(small.auto, 32768); // qwen2.5:3b on the 6 GiB laptop: fits, capped by its own 32k
});

test("a bigger number in Ollama's own settings is followed, a smaller one is not", () => {
  assert.equal(fitWindow({ vramTotal: 6 * GiB, ramTotal: 32 * GiB, weights: 6 * GiB, perToken: 16384, modelMax: 131072, ollamaCtx: 65536 }).auto, 65536);
  assert.equal(fitWindow({ vramTotal: 6 * GiB, ramTotal: 32 * GiB, weights: 6 * GiB, perToken: 16384, modelMax: 131072, ollamaCtx: 4096 }).auto, 32768);
  assert.equal(fitWindow({ perToken: 0 }), null); // unknown cost: the caller keeps its old rule
});

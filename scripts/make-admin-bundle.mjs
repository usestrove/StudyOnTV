#!/usr/bin/env node
// 将 parent-ui 构建产物 admin/ 打包为离线 ZIP 与 admin-meta.json，供家长端按 uiHash 增量同步，
// 使远程连接中继流量彻底剥离静态资源。零第三方依赖，跨平台可复现。
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_DIR = path.resolve(SCRIPT_DIR, '..');
const DEFAULT_ADMIN_DIR = path.join(REPO_DIR, 'admin');
// ParentRuntimeNet.MAX_HTTP_BYTES = 4 MiB；留足余量，防止超大面板包在旧宿主下载失败
const MAX_ZIP_BYTES = 3_600_000;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function shouldExclude(relPosix) {
  if (relPosix === 'sw.js' || relPosix === 'manifest.webmanifest') return true;
  if (relPosix.startsWith('icons/')) return true;
  if (relPosix.endsWith('.map')) return true;
  return false;
}

function collectFiles(rootDir, curDir = rootDir, acc = []) {
  for (const entry of fs.readdirSync(curDir, { withFileTypes: true })) {
    const full = path.join(curDir, entry.name);
    if (entry.isDirectory()) {
      collectFiles(rootDir, full, acc);
    } else if (entry.isFile()) {
      const rel = path.relative(rootDir, full).replace(/\\/g, '/');
      if (!shouldExclude(rel)) acc.push({ rel, full });
    }
  }
  return acc;
}

/** 构造标准 PKZIP 归档（固定 DOS 时间戳保证同内容同 SHA-256，兼容 Android ZipInputStream）。 */
function buildDeterministicZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  // 固定 DOS 时间: 2026-01-01 00:00:00
  const dosTime = 0;
  const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1;

  for (const item of entries) {
    const nameBuf = Buffer.from(item.rel, 'utf8');
    const rawBuf = item.data;
    const deflated = zlib.deflateRawSync(rawBuf, { level: 9 });
    const useDeflate = deflated.length < rawBuf.length;
    const method = useDeflate ? 8 : 0;
    const body = useDeflate ? deflated : rawBuf;
    const crc = crc32(rawBuf);

    const localHdr = Buffer.alloc(30);
    localHdr.writeUInt32LE(0x04034b50, 0);
    localHdr.writeUInt16LE(20, 4);
    localHdr.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHdr.writeUInt16LE(method, 8);
    localHdr.writeUInt16LE(dosTime, 10);
    localHdr.writeUInt16LE(dosDate, 12);
    localHdr.writeUInt32LE(crc, 14);
    localHdr.writeUInt32LE(body.length, 18);
    localHdr.writeUInt32LE(rawBuf.length, 22);
    localHdr.writeUInt16LE(nameBuf.length, 26);
    localHdr.writeUInt16LE(0, 28);
    localParts.push(localHdr, nameBuf, body);

    const centralHdr = Buffer.alloc(46);
    centralHdr.writeUInt32LE(0x02014b50, 0);
    centralHdr.writeUInt16LE(20, 4);
    centralHdr.writeUInt16LE(20, 6);
    centralHdr.writeUInt16LE(0x0800, 8);
    centralHdr.writeUInt16LE(method, 10);
    centralHdr.writeUInt16LE(dosTime, 12);
    centralHdr.writeUInt16LE(dosDate, 14);
    centralHdr.writeUInt32LE(crc, 16);
    centralHdr.writeUInt32LE(body.length, 20);
    centralHdr.writeUInt32LE(rawBuf.length, 24);
    centralHdr.writeUInt16LE(nameBuf.length, 28);
    centralHdr.writeUInt16LE(0, 30);
    centralHdr.writeUInt16LE(0, 32);
    centralHdr.writeUInt16LE(0, 34);
    centralHdr.writeUInt16LE(0, 36);
    centralHdr.writeUInt32LE(0, 38);
    centralHdr.writeUInt32LE(offset, 42);
    centralParts.push(centralHdr, nameBuf);

    offset += localHdr.length + nameBuf.length + body.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

function main() {
  const args = process.argv.slice(2);
  let outDir = '';
  let adminDir = DEFAULT_ADMIN_DIR;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--admin-dir') adminDir = path.resolve(args[++i] || '');
    else if (!outDir) outDir = path.resolve(a);
  }
  if (!outDir) {
    console.error('用法: node scripts/make-admin-bundle.mjs <outDir> [--admin-dir <dir>]');
    process.exit(1);
  }
  if (!fs.existsSync(path.join(adminDir, 'index.html'))) {
    console.error(`缺少构建产物 ${path.join(adminDir, 'index.html')}，请先执行 parent-ui npm run build`);
    process.exit(1);
  }

  const files = collectFiles(adminDir).sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));
  if (files.length === 0) {
    console.error('admin/ 中没有可打包文件');
    process.exit(1);
  }

  const contentHash = crypto.createHash('sha256');
  let rawBytesTotal = 0;
  const entries = files.map(item => {
    const data = fs.readFileSync(item.full);
    rawBytesTotal += data.length;
    contentHash.update(item.rel, 'utf8');
    contentHash.update('\0');
    contentHash.update(data);
    return { rel: item.rel, data };
  });

  const uiHash = contentHash.digest('hex').slice(0, 12);
  const zipBuf = buildDeterministicZip(entries);
  if (zipBuf.length > MAX_ZIP_BYTES) {
    console.error(`admin 离线包体积 ${zipBuf.length} 超过上限 ${MAX_ZIP_BYTES} 字节`);
    process.exit(1);
  }
  const zipSha256 = crypto.createHash('sha256').update(zipBuf).digest('hex');
  const zipName = `admin-ui-${uiHash}.zip`;

  fs.mkdirSync(outDir, { recursive: true });
  const zipPath = path.join(outDir, zipName);
  fs.writeFileSync(zipPath, zipBuf);

  const meta = {
    v: 1,
    uiHash,
    file: zipName,
    sha256: zipSha256,
    size: zipBuf.length,
    rawSize: rawBytesTotal,
    fileCount: entries.length,
    updatedAt: new Date().toISOString(),
  };
  fs.writeFileSync(path.join(outDir, 'admin-meta.json'), JSON.stringify(meta, null, 2) + '\n', 'utf8');
  fs.writeFileSync(path.join(outDir, 'SHA256SUMS.txt'), `${zipSha256}  ${zipName}\n`, 'utf8');

  console.log(
    `admin-bundle ok: ${zipName} (${(zipBuf.length / 1024).toFixed(1)} KB / raw ${(rawBytesTotal / 1024).toFixed(1)} KB, ${entries.length} files, sha256=${zipSha256.slice(0, 12)})`,
  );
}

main();

"use strict";

// Gera build/icon.ico (formato ICO com PNG embutido 256x256/512x512 suportado pelo Windows Vista+ e electron-builder)
// e copia build/icon.png a partir de shared/icon-512.png sem dependências externas.
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const srcPng = path.join(root, "shared", "icon-512.png");
const buildDir = path.join(root, "build");
const outPng = path.join(buildDir, "icon.png");
const outIco = path.join(buildDir, "icon.ico");

if (!fs.existsSync(srcPng)) {
  throw new Error("shared/icon-512.png não encontrado.");
}

fs.mkdirSync(buildDir, { recursive: true });
const pngBuf = fs.readFileSync(srcPng);
fs.writeFileSync(outPng, pngBuf);

// Cabeçalho ICONDIR (6 bytes) + 1 entrada ICONDIRENTRY (16 bytes) + dados PNG
const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0); // reserved
header.writeUInt16LE(1, 2); // type = ICO
header.writeUInt16LE(1, 4); // count = 1 image

const entry = Buffer.alloc(16);
entry.writeUInt8(0, 0); // width = 0 => 256+ px PNG
entry.writeUInt8(0, 1); // height = 0 => 256+ px PNG
entry.writeUInt8(0, 2); // color count
entry.writeUInt8(0, 3); // reserved
entry.writeUInt16LE(1, 4); // planes
entry.writeUInt16LE(32, 6); // bpp
entry.writeUInt32LE(pngBuf.length, 8); // bytes in resource
entry.writeUInt32LE(6 + 16, 12); // offset to image data

fs.writeFileSync(outIco, Buffer.concat([header, entry, pngBuf]));
console.log("[make-ico] Ícones gerados em build/icon.png e build/icon.ico (" + pngBuf.length + " bytes PNG)");

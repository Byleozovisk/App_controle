"use strict";

const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const outDir = path.join(root, "www");

const FILES_TO_COPY = [
  "index.html",
  "app.css",
  "app.js",
  "manifest.json",
  "sw.js"
];

const DIRS_TO_COPY = [
  "shared",
  "modules"
];

function copyRecursive(src, dest) {
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      copyRecursive(path.join(src, entry), path.join(dest, entry));
    }
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

for (const file of FILES_TO_COPY) {
  const src = path.join(root, file);
  if (!fs.existsSync(src)) throw new Error("Arquivo ausente: " + file);
  copyRecursive(src, path.join(outDir, file));
}

for (const dir of DIRS_TO_COPY) {
  const src = path.join(root, dir);
  if (!fs.existsSync(src)) throw new Error("Diretório ausente: " + dir);
  copyRecursive(src, path.join(outDir, dir));
}

console.log("[prepare-www] Copiado com sucesso para:", outDir);

"use strict";

const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const icon192 = path.join(root, "shared", "icon-192.png");
const icon512 = path.join(root, "shared", "icon-512.png");
const resDir = path.join(root, "android", "app", "src", "main", "res");

if (!fs.existsSync(resDir)) {
  throw new Error("Diretório android/.../res não encontrado.");
}

// Substitui ícones padrão do Capacitor pelo ícone do Controle Vida
const mipmaps = ["mipmap-mdpi", "mipmap-hdpi", "mipmap-xhdpi", "mipmap-xxhdpi", "mipmap-xxxhdpi"];
for (const dir of mipmaps) {
  const full = path.join(resDir, dir);
  if (!fs.existsSync(full)) continue;
  const src = (dir === "mipmap-xxhdpi" || dir === "mipmap-xxxhdpi") ? icon512 : icon192;
  for (const name of ["ic_launcher.png", "ic_launcher_round.png", "ic_launcher_foreground.png"]) {
    const dest = path.join(full, name);
    if (fs.existsSync(dest)) fs.copyFileSync(src, dest);
  }
}

// Atualiza background do ícone adaptativo para o verde floresta V22 (#122B22)
const bgXml = path.join(resDir, "values", "ic_launcher_background.xml");
if (fs.existsSync(bgXml)) {
  fs.writeFileSync(bgXml, '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#122B22</color>\n</resources>\n');
}

console.log("[prepare-android-icons] Ícones do Controle Vida aplicados ao projeto Android.");

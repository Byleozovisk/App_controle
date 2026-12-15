"use strict";

const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const srcWin = path.join(root, "dist", "win");
const outWin = path.join(root, "builds", "Windows");

fs.mkdirSync(outWin, { recursive: true });

if (fs.existsSync(srcWin)) {
  for (const old of fs.readdirSync(outWin)) {
    if (old.toLowerCase().endsWith(".exe")) fs.rmSync(path.join(outWin, old), { force: true });
  }
  const exes = fs.readdirSync(srcWin).filter((f) => f.toLowerCase().endsWith(".exe"));
  for (const exe of exes) {
    const src = path.join(srcWin, exe);
    const dest = path.join(outWin, exe);
    fs.copyFileSync(src, dest);
    const mb = (fs.statSync(dest).size / (1024 * 1024)).toFixed(2);
    console.log("[organize-builds] Windows pronto:", dest, "(" + mb + " MB)");
  }
}

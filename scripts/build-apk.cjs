"use strict";

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const root = path.resolve(__dirname, "..");
const localAppData = process.env.LOCALAPPDATA || "";
const toolsDir = path.join(localAppData, "ControleVidaTools");
const javaHome = process.env.JAVA_HOME && fs.existsSync(path.join(process.env.JAVA_HOME, "bin", "javac.exe"))
  ? process.env.JAVA_HOME
  : path.join(toolsDir, "jdk21");
const androidHome = process.env.ANDROID_HOME && fs.existsSync(process.env.ANDROID_HOME)
  ? process.env.ANDROID_HOME
  : path.join(toolsDir, "android-sdk");

if (!fs.existsSync(path.join(javaHome, "bin", "java.exe"))) {
  throw new Error("JDK 21 não encontrado em: " + javaHome);
}
if (!fs.existsSync(androidHome)) {
  throw new Error("Android SDK não encontrado em: " + androidHome);
}

function runCmdFile(cmdPath, args, opts) {
  if (process.platform === "win32") {
    const comspec = process.env.ComSpec || "cmd.exe";
    execFileSync(comspec, ["/d", "/s", "/c", cmdPath, ...args], opts);
  } else {
    execFileSync(cmdPath, args, opts);
  }
}

// 1) Atualiza www/, aplica ícones e sincroniza Capacitor Android
execFileSync(process.execPath, [path.join(root, "scripts", "prepare-www.cjs")], { stdio: "inherit" });
execFileSync(process.execPath, [path.join(root, "scripts", "prepare-android-icons.cjs")], { stdio: "inherit" });
runCmdFile(path.join(root, "node_modules", ".bin", "cap.cmd"), ["sync", "android"], { cwd: root, stdio: "inherit" });

// 2) Grava android/local.properties (ignorado pelo git)
const escapedSdk = androidHome.replace(/\\/g, "\\\\").replace(/:/g, "\\:");
fs.writeFileSync(path.join(root, "android", "local.properties"), "sdk.dir=" + escapedSdk + "\n");

// 3) Compila APK (assembleDebug — instalável direto no Android)
const env = Object.assign({}, process.env, {
  JAVA_HOME: javaHome,
  ANDROID_HOME: androidHome,
  ANDROID_SDK_ROOT: androidHome,
  PATH: path.join(javaHome, "bin") + path.delimiter + process.env.PATH
});

const androidDir = path.join(root, "android");
const gradlew = process.platform === "win32" ? path.join(androidDir, "gradlew.bat") : path.join(androidDir, "gradlew");
runCmdFile(gradlew, ["assembleDebug", "--no-daemon"], { cwd: androidDir, env, stdio: "inherit" });

// 4) Copia APK pronto e limpo para builds/Android/Controle-Vida-1.0.0.apk
const builtApk = path.join(androidDir, "app", "build", "outputs", "apk", "debug", "app-debug.apk");
if (!fs.existsSync(builtApk)) {
  throw new Error("APK não encontrado em: " + builtApk);
}
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const appVer = pkg.version || "1.0.0";
const outDir = path.join(root, "builds", "Android");
fs.mkdirSync(outDir, { recursive: true });
for (const old of fs.readdirSync(outDir)) {
  if (old.toLowerCase().endsWith(".apk")) fs.rmSync(path.join(outDir, old), { force: true });
}
const finalApk = path.join(outDir, "Controle-Vida-" + appVer + ".apk");
fs.copyFileSync(builtApk, finalApk);
const sizeMb = (fs.statSync(finalApk).size / (1024 * 1024)).toFixed(2);
console.log("[build-apk] APK pronto em:", finalApk, "(" + sizeMb + " MB)");

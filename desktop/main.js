"use strict";

const { app, BrowserWindow, Menu, shell, session } = require("electron");
const http = require("http");
const fs = require("fs");
const path = require("path");

const PREFERRED_PORT = 41730;
const APP_ROOT = path.resolve(__dirname, "..", "www");
const ICON_PATH = path.resolve(__dirname, "..", "build", "icon.png");

const CSP_HEADER = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com https://accounts.google.com https://apis.google.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https://drive.google.com https://lh3.googleusercontent.com https://*.googleusercontent.com",
  "connect-src 'self' https://script.google.com https://script.googleusercontent.com https://generativelanguage.googleapis.com https://www.googleapis.com https://accounts.google.com https://oauth2.googleapis.com https://api.github.com https://api.pluggy.ai https://*.workers.dev",
  "frame-src 'self' https://accounts.google.com",
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'"
].join("; ");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2"
};

let mainWindow = null;
let localServer = null;
let serverOrigin = "";

// Garante instância única (foca a janela existente se o usuário abrir o .exe de novo)
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

function startLocalServer(port) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      if (req.method !== "GET" && req.method !== "HEAD") {
        res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Method Not Allowed");
        return;
      }

      let pathname = "/";
      try {
        pathname = decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname);
      } catch (_) {
        res.writeHead(400);
        res.end("Bad Request");
        return;
      }

      if (pathname === "/") pathname = "/index.html";
      const safeRel = pathname.replace(/^\/+/, "");
      const filePath = path.resolve(APP_ROOT, safeRel);

      // Proteção estrita contra path traversal
      if (!filePath.startsWith(APP_ROOT + path.sep) && filePath !== APP_ROOT) {
        res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Forbidden");
        return;
      }

      fs.stat(filePath, (err, st) => {
        if (err || !st.isFile()) {
          res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
          res.end("Not Found");
          return;
        }
        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, {
          "Content-Type": MIME[ext] || "application/octet-stream",
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
          "X-Frame-Options": "SAMEORIGIN",
          "Referrer-Policy": "no-referrer",
          "Content-Security-Policy": CSP_HEADER
        });
        if (req.method === "HEAD") {
          res.end();
          return;
        }
        fs.createReadStream(filePath).pipe(res);
      });
    });

    server.once("error", (err) => {
      if (err && err.code === "EADDRINUSE" && port !== 0) {
        startLocalServer(0).then(resolve, reject);
      } else {
        reject(err);
      }
    });

    // Bind estrito em 127.0.0.1 (inacessível na rede local/externa)
    server.listen(port, "127.0.0.1", () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

function isAllowedOAuthUrl(urlStr) {
  try {
    const u = new URL(urlStr);
    return (
      u.protocol === "https:" &&
      (u.hostname === "accounts.google.com" ||
        u.hostname.endsWith(".google.com") ||
        u.hostname === "oauth2.googleapis.com")
    );
  } catch (_) {
    return false;
  }
}

function isSafeExternalUrl(urlStr) {
  try {
    const u = new URL(urlStr);
    return u.protocol === "https:";
  } catch (_) {
    return false;
  }
}

function buildAppMenu() {
  const template = [
    {
      label: "Arquivo",
      submenu: [
        { label: "Recarregar", accelerator: "CmdOrCtrl+R", click: () => mainWindow && mainWindow.reload() },
        { type: "separator" },
        { label: "Sair", accelerator: "Alt+F4", role: "quit" }
      ]
    },
    {
      label: "Editar",
      submenu: [
        { label: "Desfazer", role: "undo" },
        { label: "Refazer", role: "redo" },
        { type: "separator" },
        { label: "Recortar", role: "cut" },
        { label: "Copiar", role: "copy" },
        { label: "Colar", role: "paste" },
        { label: "Selecionar tudo", role: "selectAll" }
      ]
    },
    {
      label: "Exibir",
      submenu: [
        { label: "Aumentar zoom", role: "zoomIn" },
        { label: "Diminuir zoom", role: "zoomOut" },
        { label: "Zoom padrão", role: "resetZoom" },
        { type: "separator" },
        { label: "Tela cheia", role: "togglefullscreen" },
        { label: "Ferramentas de Desenvolvedor", accelerator: "CmdOrCtrl+Shift+I", role: "toggleDevTools" }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function createWindow() {
  const started = await startLocalServer(PREFERRED_PORT);
  localServer = started.server;
  serverOrigin = "http://127.0.0.1:" + started.port;

  // Controle rigoroso de permissões: apenas notificações e câmera vindas do próprio app (incluindo iframes da mesma origem)
  session.defaultSession.setPermissionCheckHandler((webContents, permission, requestingOrigin) => {
    const isOwn = requestingOrigin === serverOrigin;
    return isOwn && (permission === "notifications" || permission === "media");
  });
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const reqUrl = (details && details.requestingUrl) || webContents.getURL() || "";
    const isOwnOrigin = reqUrl.startsWith(serverOrigin);
    if (isOwnOrigin && (permission === "notifications" || permission === "media")) {
      callback(true);
    } else {
      callback(false);
    }
  });

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 380,
    minHeight: 600,
    title: "Controle Vida",
    backgroundColor: "#0B1713",
    icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      spellcheck: true
    }
  });

  // Gerencia abertura de links externos (ex.: aistudio.google.com) e popups OAuth do Google
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedOAuthUrl(url)) {
      return {
        action: "allow",
        overrideBrowserWindowOptions: {
          width: 520,
          height: 680,
          autoHideMenuBar: true,
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            webSecurity: true
          }
        }
      };
    }
    if (isSafeExternalUrl(url)) {
      shell.openExternal(url);
    }
    return { action: "deny" };
  });

  // Bloqueia navegação acidental da janela principal para domínios externos
  mainWindow.webContents.on("will-navigate", (ev, url) => {
    if (!url.startsWith(serverOrigin) && !isAllowedOAuthUrl(url)) {
      ev.preventDefault();
      if (isSafeExternalUrl(url)) shell.openExternal(url);
    }
  });

  buildAppMenu();
  await mainWindow.loadURL(serverOrigin + "/index.html");

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

app.whenReady().then(createWindow).catch((err) => {
  console.error("Falha ao iniciar Controle Vida:", err);
  app.quit();
});

app.on("window-all-closed", () => {
  if (localServer) {
    try { localServer.close(); } catch (_) {}
    localServer = null;
  }
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

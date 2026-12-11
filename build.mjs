// esbuild で画面をまとめる(Electron もブラウザも同じ dist/ を開く)
import { build } from "esbuild";
import { cpSync, mkdirSync } from "node:fs";
mkdirSync("dist", { recursive: true });
await build({ bundle: true, sourcemap: true, logLevel: "warning", target: "es2022", entryPoints: ["src/app/main.ts"], outfile: "dist/app.js", platform: "browser", format: "iife" });
cpSync("src/renderer/style.css", "dist/style.css");
cpSync("src/app/index.html", "dist/index.html");
cpSync("assets/icon.svg", "dist/icon.svg");
console.log("build ok");

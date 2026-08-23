#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { resolve } from "node:path";

const distDir = resolve(process.argv[2] ?? "dist");
const manifestPath = resolve(distDir, ".vite/manifest.json");
const jsBudget = Number(process.env.BUNDLE_INITIAL_JS_GZIP_BUDGET ?? 220 * 1024);
const cssBudget = Number(process.env.BUNDLE_INITIAL_CSS_GZIP_BUDGET ?? 40 * 1024);

const gzipBytes = (files) => files.reduce((total, file) => total + gzipSync(readFileSync(resolve(distDir, file))).length, 0);
let jsFiles;
let cssFiles;

if (existsSync(manifestPath)) {
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    const entry = Object.values(manifest).find((chunk) => chunk.isEntry && chunk.src === "index.html");
    if (!entry) throw new Error("index.html entry not found in Vite manifest.");
    const chunks = new Set();
    const collect = (chunk) => {
        if (!chunk || chunks.has(chunk.file)) return;
        chunks.add(chunk.file);
        for (const imported of chunk.imports ?? []) collect(manifest[imported]);
    };
    collect(entry);
    jsFiles = [...chunks].filter((file) => file.endsWith(".js"));
    cssFiles = [...new Set([...chunks].flatMap((file) => manifest[Object.keys(manifest).find((key) => manifest[key].file === file)]?.css ?? []))];
} else {
    const htmlPath = resolve(distDir, "index.html");
    if (!existsSync(htmlPath)) throw new Error(`Build output not found: ${htmlPath}. Run vite build first.`);
    const html = readFileSync(htmlPath, "utf8");
    const files = [...html.matchAll(/(?:src|href)="\/(assets\/[^\"]+)"/g)].map((match) => match[1]);
    jsFiles = files.filter((file) => file.endsWith(".js"));
    cssFiles = files.filter((file) => file.endsWith(".css"));
}
const jsBytes = gzipBytes(jsFiles);
const cssBytes = gzipBytes(cssFiles);
const format = (bytes) => `${(bytes / 1024).toFixed(1)} KiB`;

console.log(`Initial JS gzip: ${format(jsBytes)} / ${format(jsBudget)}`);
console.log(`Initial CSS gzip: ${format(cssBytes)} / ${format(cssBudget)}`);
if (jsBytes > jsBudget || cssBytes > cssBudget) process.exitCode = 1;

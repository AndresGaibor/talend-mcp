/**
 * Genera en dist/ los binarios de cada plataforma y checksums.txt, los mismos que sube el release.
 *   bun run release:build            -> las cuatro plataformas
 *   bun run release:build linux-x64  -> solo una (para probar)
 */
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");
const DIST = join(ROOT, "dist");
const ALL = ["windows-x64", "linux-x64", "darwin-arm64", "darwin-x64"];
const targets = process.argv.slice(2).length ? process.argv.slice(2) : ALL;

rmSync(DIST, { recursive: true, force: true });
mkdirSync(DIST, { recursive: true });

const lines: string[] = [];
for (const target of targets) {
  if (!ALL.includes(target)) throw new Error(`Plataforma desconocida: ${target}. Validas: ${ALL.join(", ")}`);
  const name = `talend-mcp-${target}${target.startsWith("windows") ? ".exe" : ""}`;
  const out = join(DIST, name);
  const r = Bun.spawnSync(["bun", "build", "--compile", `--target=bun-${target}`, "src/cli/main.ts", "--outfile", out], { cwd: ROOT, stdout: "inherit", stderr: "inherit" });
  if (r.exitCode !== 0) throw new Error(`Fallo compilando ${target}`);
  lines.push(`${createHash("sha256").update(readFileSync(out)).digest("hex")}  ${name}`);
}
// El update site del Bridge lo genera Maven (cd talend-studio-bridge && mvn clean verify -DskipTests); si ya esta
// construido, viaja con los binarios y su checksum, para que los instaladores y `bridge install` lo encuentren.
const MAVEN = join(ROOT, "talend-studio-bridge", "com.andres.talend.bridge.repository", "target");
const p2 = existsSync(MAVEN) ? readdirSync(MAVEN).find((n) => /^com\.andres\.talend\.bridge\.repository-.*\.zip$/.test(n)) : undefined;
if (p2) {
  copyFileSync(join(MAVEN, p2), join(DIST, "talend-bridge-p2.zip"));
  lines.push(`${createHash("sha256").update(readFileSync(join(DIST, "talend-bridge-p2.zip"))).digest("hex")}  talend-bridge-p2.zip`);
} else {
  console.warn("Aviso: no hay update site del Bridge construido; dist/ no lleva talend-bridge-p2.zip.");
}
writeFileSync(join(DIST, "checksums.txt"), `${lines.join("\n")}\n`);
console.log(`\n${lines.join("\n")}`);

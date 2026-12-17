import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

const ASSET = "talend-bridge-p2.zip";
const ROOT = join(import.meta.dir, "..", "..");

/**
 * Donde puede estar el update site del Bridge sin descargar nada: la copia que deja el instalador, junto al
 * binario y, desde una copia del codigo, `dist/`. No se busca en `target/` de Maven: puede ser un build viejo que
 * degradaria el plugin; `release:build` lo copia a `dist/` cuando se decide.
 */
export function localUpdateSites(home: string = homedir(), execPath: string = process.execPath): string[] {
  return [join(home, ".talend-mcp", "bridge", ASSET), join(dirname(execPath), ASSET), join(ROOT, "dist", ASSET)].filter((p) => existsSync(p));
}

/** Verifica el zip solo si junto a el hay un checksums.txt que lo lista (el instalador lo deja asi). */
function verifyIfListed(zipPath: string, bytes: Uint8Array): boolean {
  const sums = join(dirname(zipPath), "checksums.txt");
  if (!existsSync(sums)) return false;
  const text = readFileSync(sums, "utf8");
  if (!text.split(/\r?\n/).some((l) => l.includes(ASSET))) return false;
  verifyChecksum(bytes, text);
  return true;
}

/** Sin checksum no se instala: el plugin se ejecuta dentro de Studio, con acceso a tus proyectos. */
export function verifyChecksum(bytes: Uint8Array, checksums: string, asset = ASSET): void {
  const line = checksums.split(/\r?\n/).find((l) => l.includes(asset));
  if (!line) throw new Error(`checksums.txt no lista ${asset}`);
  const expected = line.trim().split(/\s+/)[0]!.toLowerCase();
  const actual = createHash("sha256").update(bytes).digest("hex");
  if (actual !== expected) throw new Error(`El checksum no coincide (esperado ${expected}, obtenido ${actual}). No se instala.`);
}

/** tar (bsdtar) viene en Windows 10+ y macOS y sabe leer zip; en Linux se prueba unzip. */
function extract(zip: string, dest: string): void {
  const attempts: string[][] = [["tar", "-xf", zip, "-C", dest], ["unzip", "-q", "-o", zip, "-d", dest]];
  for (const cmd of attempts) {
    if (!Bun.which(cmd[0]!)) continue;
    if (Bun.spawnSync(cmd, { stdout: "pipe", stderr: "pipe" }).exitCode === 0) return;
  }
  throw new Error("No se pudo descomprimir el update site (hace falta tar o unzip).");
}

/** El update site es la carpeta que contiene `plugins/`; el zip puede traerla en la raiz o en una subcarpeta. */
function findRepo(dir: string): string | null {
  if (readdirSync(dir).includes("plugins")) return dir;
  for (const name of readdirSync(dir)) {
    const sub = join(dir, name);
    if (statSync(sub).isDirectory() && readdirSync(sub).includes("plugins")) return sub;
  }
  return null;
}

/** `talend-mcp bridge install [--from <zip|carpeta>] [--dry-run]` o `bridge uninstall [--dry-run]`. Sin `--from`, usa el update site local. */
export async function runBridgeCommand(opts: { action?: string; from?: string; dryRun: boolean }): Promise<number> {
  if (opts.action === "uninstall") {
    try {
      const { uninstallBridge } = await import("../../scripts/uninstall-bridge");
      process.exitCode = 0;
      await uninstallBridge({ dryRun: opts.dryRun });
      return Number(process.exitCode ?? 0);
    } catch (error) {
      console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
      return 1;
    }
  }
  if (opts.action !== "install") {
    console.error("Uso: talend-mcp bridge <install|uninstall> [--from <zip|carpeta>] [--dry-run]");
    return 2;
  }
  const work = mkdtempSync(join(tmpdir(), "talend-bridge-"));
  try {
    let repoDir: string;
    const source = opts.from ? resolve(opts.from) : localUpdateSites()[0];
    if (!source) {
      throw new Error(
        `No hay un update site local del Bridge (${ASSET}). Indica uno con --from <zip|carpeta> o genera el plugin ` +
          `(cd talend-studio-bridge && mvn clean verify -DskipTests) y repite desde la copia del proyecto.`,
      );
    }
    if (statSync(source).isDirectory()) {
      repoDir = source;
    } else {
      const zipPath = source;
      if (verifyIfListed(zipPath, new Uint8Array(readFileSync(zipPath)))) console.log("Checksum verificado.");
      const dest = join(work, "update-site");
      mkdirSync(dest);
      extract(zipPath, dest);
      const found = findRepo(dest);
      if (!found) throw new Error("El zip no es un update site de p2 (no contiene plugins/).");
      repoDir = found;
    }
    // Import dinamico: el instalador arrastra la deteccion de Studio y solo hace falta aqui.
    const { installBridge } = await import("../../scripts/install-bridge");
    process.exitCode = 0;
    await installBridge({ repoDir, dryRun: opts.dryRun });
    return Number(process.exitCode ?? 0);
  } catch (error) {
    console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

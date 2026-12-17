import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { localUpdateSites, verifyChecksum } from "../../src/cli/bridge-command";
import { bridgeJarVersion } from "../../scripts/install-bridge";

const bytes = new TextEncoder().encode("contenido del zip");
const sha = createHash("sha256").update(bytes).digest("hex");

describe("verifyChecksum", () => {
  test("acepta el checksum correcto, con formato sha256sum", () => {
    expect(() => verifyChecksum(bytes, `${sha} *talend-bridge-p2.zip\n${"a".repeat(64)}  otro.exe\n`)).not.toThrow();
  });

  test("rechaza un checksum distinto", () => {
    expect(() => verifyChecksum(bytes, `${"0".repeat(64)}  talend-bridge-p2.zip\n`)).toThrow(/no coincide/);
  });

  test("rechaza si checksums.txt no lista el archivo", () => {
    expect(() => verifyChecksum(bytes, `${sha}  otro.exe\n`)).toThrow(/no lista/);
  });
});

describe("localUpdateSites", () => {
  test("la copia que deja el instalador va primero y no hay red de por medio", () => {
    const home = mkdtempSync(join(tmpdir(), "talend-home-"));
    mkdirSync(join(home, ".talend-mcp", "bridge"), { recursive: true });
    const zip = join(home, ".talend-mcp", "bridge", "talend-bridge-p2.zip");
    writeFileSync(zip, "zip");
    expect(localUpdateSites(home, join(home, "no-existe", "talend-mcp.exe"))[0]).toBe(zip);
  });

  test("sin ninguna copia local no devuelve nada del home", () => {
    const home = mkdtempSync(join(tmpdir(), "talend-home-"));
    expect(localUpdateSites(home, join(home, "x", "talend-mcp.exe")).some((p) => p.startsWith(home))).toBe(false);
  });
});

describe("bridgeJarVersion", () => {
  test("extrae la version del nombre del jar del update site", () => {
    expect(bridgeJarVersion("/x/plugins/com.andres.talend.bridge_0.1.0.202611191543.jar")).toBe("0.1.0.202611191543");
    expect(bridgeJarVersion("/x/plugins/otro_1.0.0.jar")).toBeNull();
  });
});

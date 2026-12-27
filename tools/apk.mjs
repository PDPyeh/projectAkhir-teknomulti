// Membungkus folder game/ jadi APK dengan alat Android SDK yang sudah terpasang, tanpa Gradle dan tanpa paket tambahan.
//   npm run apk        hasilnya apk/Nyala-<versi>.apk
// Untuk update, naikkan "version" di package.json dulu. Kuncinya harus tetap sama, karena HP menolak update yang ditandatangani kunci lain.
// Kunci itu dua file yang tidak ikut ke GitHub: android/nyala.keystore dan kata sandinya, android/nyala.password. Simpan salinan keduanya.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { cp, mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url)), ANDROID = join(ROOT, "android"), GAME = join(ROOT, "game");
const TARGET = 36, OLDEST = 26; // Android 16, dan Android 8 yang paling lama masih bisa
const LAPTOP_ONLY = /^(aset\.html|viewer\.css|src[\\/]viewer)$/; // penampil aset tidak ikut
const KEY = join(ANDROID, "nyala.keystore"), PASSWORD = join(ANDROID, "nyala.password");

const { version, author } = JSON.parse(await readFile(join(ROOT, "package.json"), "utf8"));
const [major, minor, patch] = version.split(".").map(Number);
const SDK = process.env.ANDROID_HOME ?? join(process.env.LOCALAPPDATA ?? "", "Android/Sdk"), PLATFORM = join(SDK, `platforms/android-${TARGET}/android.jar`);
if (!existsSync(PLATFORM)) throw new Error(`Android SDK ${TARGET} belum terpasang di ${SDK}.`);
const newest = (await readdir(join(SDK, "build-tools"))).sort((a, b) => a.localeCompare(b, "en", { numeric: true })).at(-1);
const buildTool = (name) => join(SDK, "build-tools", newest, name);
const jdk = spawnSync("java", ["-XshowSettings:properties", "-version"], { encoding: "utf8" }).stderr?.match(/java\.home = (.+)/)?.[1].trim();
if (!jdk) throw new Error("Java (JDK) belum terpasang.");
const run = (file, ...args) => execFileSync(file, args, { stdio: ["ignore", "ignore", "inherit"] });
const java = (tool, ...args) => run(join(jdk, "bin", tool), ...args);

const work = await mkdtemp(join(tmpdir(), "nyala-apk-")), at = (name) => join(work, name);
try {
  await cp(GAME, at("assets"), { recursive: true, filter: (path) => !LAPTOP_ONLY.test(relative(GAME, path)) });
  const page = await readFile(join(GAME, "index.html"), "utf8");
  await writeFile(at("assets/index.html"), page.replace(/\s*<script data-only="laptop">[\s\S]*?<\/script>/, ""));

  run(buildTool("aapt2"), "compile", "--dir", join(ANDROID, "res"), "-o", at("res.zip"));
  run(buildTool("aapt2"), "link", "-o", at("isi.apk"), "-I", PLATFORM, "--manifest", join(ANDROID, "AndroidManifest.xml"), "--java", at("gen"),
    "--min-sdk-version", `${OLDEST}`, "--target-sdk-version", `${TARGET}`, "--version-name", version, "--version-code", `${major * 10000 + minor * 100 + patch}`, at("res.zip"));
  java("javac", "-nowarn", "--release", "11", "-classpath", PLATFORM, "-sourcepath", at("gen"), "-d", at("classes"), join(ANDROID, "MainActivity.java"));
  java("jar", "--create", "--file", at("classes.jar"), "-C", at("classes"), ".");
  java("java", "-cp", buildTool("lib/d8.jar"), "com.android.tools.r8.D8", "--release", "--lib", PLATFORM, "--min-api", `${OLDEST}`, "--output", work, at("classes.jar"));
  // Isi game dimasukkan oleh jar, bukan aapt2 -A: di Windows aapt2 menulis nama foldernya dengan garis miring terbalik, dan Android tidak menemukannya
  java("jar", "--update", "--no-manifest", "--file", at("isi.apk"), "-C", work, "classes.dex", "-C", work, "assets");
  run(buildTool("zipalign"), "-f", "4", at("isi.apk"), at("rapi.apk"));

  if (!existsSync(KEY)) {
    if (!existsSync(PASSWORD)) await writeFile(PASSWORD, crypto.randomUUID());
    java("keytool", "-genkeypair", "-keystore", KEY, "-storepass:file", PASSWORD, "-alias", "nyala", "-keyalg", "RSA", "-keysize", "4096", "-validity", "18250", "-dname", `CN=${author}`);
    console.log(`Kunci baru dibuat: ${KEY} dan ${PASSWORD}. Simpan baik-baik, semua update harus memakai kunci ini.`);
  }
  const apk = join(ROOT, "apk", `Nyala-${version}.apk`);
  await mkdir(join(ROOT, "apk"), { recursive: true });
  java("java", "--enable-native-access=ALL-UNNAMED", "-jar", buildTool("lib/apksigner.jar"), "sign", "--ks", KEY, "--ks-pass", `file:${PASSWORD}`, "--v4-signing-enabled", "false", "--out", apk, at("rapi.apk"));
  console.log(`${apk} (${((await stat(apk)).size / 1e6).toFixed(1)} MB)`);
} finally {
  await rm(work, { recursive: true, force: true });
}

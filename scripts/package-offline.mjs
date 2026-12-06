import { readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";

const directory = "dist";
const html = await readFile(join(directory, "index.html"), "utf8");
const script = html.match(/<script\b[^>]*\bsrc="([^"]+)"[^>]*><\/script>/);
const stylesheet = html.match(/<link\b[^>]*\brel="stylesheet"[^>]*\bhref="([^"]+)"[^>]*>/);
if (!script || !stylesheet) throw new Error("The offline bundle requires one script and one stylesheet.");

const readAsset = path => readFile(join(directory, "assets", basename(path)), "utf8");
const [javascript, css] = await Promise.all([readAsset(script[1]), readAsset(stylesheet[1])]);
const licenses = await Promise.all([
  "node_modules/three/LICENSE", "src/assets/kaykit/LICENSE.txt", "src/assets/activity/LICENSE.txt", "src/assets/nature/LICENSE.txt",
].map(path => readFile(path, "utf8")));
const policy = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; connect-src data: blob:";
const standalone = html
  .replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" /><meta http-equiv="Content-Security-Policy" content="${policy}">`)
  .replace(script[0], () => `<script type="module">${javascript.replaceAll(/<\/script/gi, "<\\/script")}</script>`)
  .replace(stylesheet[0], () => `<style>${css.replaceAll(/<\/style/gi, "<\\/style")}</style>`)
  .replace("</head>", () => `<!-- Third-party notices\n${licenses.join("\n").replaceAll("-->", "--&gt;")}\n-->\n</head>`);
if (!standalone.includes(policy) || /<script\b[^>]*\bsrc=|<link\b[^>]*\brel="(?:stylesheet|modulepreload)"/i.test(standalone)) {
  throw new Error("The offline page still needs external files or is missing its content security policy.");
}
await writeFile(join(directory, "obzory.html"), standalone);
console.log("Created dist/obzory.html for offline launch from disk.");

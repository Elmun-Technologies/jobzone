// Puts a raw app capture into a store frame: caption on top, phone below.
// node frame.cjs <raw.png> <out.jpg> <W> <H> "<headline with *accent*>" "<sub>"
const { chromium } = require("playwright");
const fs = require("fs");
(async () => {
  const [raw, out, W, H, head, sub] = process.argv.slice(2);
  const img = "data:image/png;base64," + fs.readFileSync(raw).toString("base64");
  const font = f => "data:font/ttf;base64," + fs.readFileSync(require("path").resolve(__dirname, "../../../../assets/fonts") + "/" + f).toString("base64");
  const w = +W, h = +H, s = w / 1080;
  const title = head.replace(/\*(.+?)\*/g, '<em>$1</em>');
  const html = `<!doctype html><html><head><style>
  @font-face{font-family:M;font-weight:300;src:url(${font("Manrope-300.ttf")})}
  @font-face{font-family:M;font-weight:500;src:url(${font("Manrope-500.ttf")})}
  @font-face{font-family:A;font-weight:900;src:url(${font("Archivo-900.ttf")})}
  html,body{margin:0;width:${w}px;height:${h}px;overflow:hidden;background:#0A0A0A}
  .bg{position:absolute;inset:0;background:
     radial-gradient(${700*s}px ${520*s}px at 85% 8%, rgba(199,251,0,.20), transparent 70%),
     radial-gradient(${600*s}px ${600*s}px at 0% 100%, rgba(199,251,0,.08), transparent 70%), #0A0A0A}
  .cap{position:absolute;left:${84*s}px;right:${84*s}px;top:${h*0.065}px;color:#fff;font-family:M}
  .mark{display:inline-flex;align-items:center;gap:${14*s}px;font:900 ${34*s}px A;letter-spacing:-.02em;color:#fff;margin-bottom:${40*s}px}
  .mark i{display:inline-grid;place-items:center;width:${58*s}px;height:${58*s}px;border-radius:${18*s}px;background:#C7FB00;color:#0A0A0A;font:900 ${26*s}px A;font-style:normal}
  h1{margin:0;font-weight:300;font-size:${92*s}px;line-height:1.02;letter-spacing:-.045em}
  h1 em{font-style:normal;color:#C7FB00;font-weight:500}
  p{margin:${26*s}px 0 0;font-size:${36*s}px;line-height:1.35;color:rgba(255,255,255,.62);font-weight:300}
  .phone{position:absolute;left:50%;transform:translateX(-50%);top:${h*0.285}px;width:${w*0.74}px;
     border-radius:${64*s}px;padding:${14*s}px;background:#1c1c1f;
     box-shadow:0 ${40*s}px ${120*s}px rgba(0,0,0,.6),0 0 0 ${2*s}px #2e2e33 inset}
  .phone img{display:block;width:100%;border-radius:${52*s}px}
  ${w > h ? `.cap{top:${h*0.2}px;right:${w*0.46}px;left:${64*s}px}
     .mark{margin-bottom:${28*s}px}
     h1{font-size:${68*s}px} p{font-size:${28*s}px}
     .phone{left:auto;right:${60*s}px;transform:rotate(-6deg);top:${h*0.12}px;width:${w*0.34}px}` : ""}
  </style></head><body><div class="bg"></div>
  <div class="cap"><div class="mark"><i>yo</i>yollla</div><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ""}</div>
  <div class="phone"><img src="${img}"></div></body></html>`;
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  await p.setContent(html, { waitUntil: "load" });
  await p.waitForTimeout(300);
  await p.screenshot({ path: out, type: "jpeg", quality: 90 });
  await b.close();
})();

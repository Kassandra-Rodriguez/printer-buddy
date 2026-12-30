// Printer Buddy widgets for the free Scriptable app.
//   Medium widget: prepped printers, 3 per page.
//   Large widget:  the whole wall, 6 printers per page.
// Set each widget's "Parameter" to its page number: 1, 2, 3...

// Filled in by the copy page.
const APP = "__APP__", API_KEY = "__API_KEY__", PROJECT = "__PROJECT__";
const LOGIN = "printer-buddy-login";   // kept in this device's Keychain

const BG = new Color("#171a21"), CARD = new Color("#222733"), INK = new Color("#f3f4f6"),
  DIM = new Color("#a7afbd"), OK = new Color("#4ade80"), LINE = new Color("#596172");

const family = config.widgetFamily || await askSize();
const page = Math.max(1, parseInt(args.widgetParameter, 10) || 1);
const data = await load();
const widget = build();
widget.url = APP;
widget.refreshAfterDate = new Date(Date.now() + 5 * 60 * 1000);
Script.setWidget(widget);
if (!config.runsInWidget) await (family === "large" ? widget.presentLarge() : widget.presentMedium());
Script.complete();

// Running inside Scriptable: ask which one to preview.
async function askSize() {
  const a = new Alert();
  a.title = "Preview which widget?";
  a.addAction("Medium: prepped printers");
  a.addAction("Large: whole wall");
  return (await a.presentSheet()) === 1 ? "large" : "medium";
}

// Latest setup from the database, or the last copy seen if it can't be reached.
async function load() {
  const fm = FileManager.local();
  const file = fm.joinPath(fm.cacheDirectory(), "printer-buddy.json");
  try {
    if (!Keychain.contains(LOGIN)) {
      if (config.runsInWidget || !(await signIn())) return null;
    }
    const { token, uid } = await session();
    const request = new Request(`https://firestore.googleapis.com/v1/projects/${PROJECT}` +
      `/databases/(default)/documents/users/${uid}/printers?pageSize=20`);
    request.headers = { Authorization: "Bearer " + token };
    request.timeoutInterval = 10;
    const answer = await request.loadJSON();
    if (answer.error) throw new Error(answer.error.message);
    const saved = (answer.documents || []).map(d => plain({ mapValue: { fields: d.fields } }));
    const fresh = { printers: farm(saved), at: Date.now() };
    fm.writeString(file, JSON.stringify(fresh));
    return fresh;
  } catch (e) {
    if (!config.runsInWidget) console.log(String(e));
    if (!fm.fileExists(file)) return null;
    return Object.assign(JSON.parse(fm.readString(file)), { offline: true });
  }
}

// Ask once, inside Scriptable. Only a sign-in token is kept, never the password.
async function signIn() {
  const a = new Alert();
  a.title = "Sign in to Printer Buddy";
  a.addTextField("Email");
  a.addSecureTextField("Password");
  a.addAction("Sign in");
  a.addCancelAction("Cancel");
  if ((await a.presentAlert()) === -1) return false;
  const request = new Request("https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=" + API_KEY);
  request.method = "POST";
  request.headers = { "Content-Type": "application/json" };
  request.body = JSON.stringify({ email: a.textFieldValue(0).trim(), password: a.textFieldValue(1), returnSecureToken: true });
  const answer = await request.loadJSON();
  if (!answer.refreshToken) {
    const no = new Alert();
    no.title = "That didn't work";
    no.message = "Check the email and password, then run the script again.";
    await no.presentAlert();
    return false;
  }
  Keychain.set(LOGIN, answer.refreshToken);
  return true;
}

async function session() {
  const request = new Request("https://securetoken.googleapis.com/v1/token?key=" + API_KEY);
  request.method = "POST";
  request.headers = { "Content-Type": "application/x-www-form-urlencoded" };
  request.body = "grant_type=refresh_token&refresh_token=" + encodeURIComponent(Keychain.get(LOGIN));
  request.timeoutInterval = 10;
  const answer = await request.loadJSON();
  if (!answer.id_token) {
    // Password changed or account removed: ask again next time.
    if (/TOKEN|USER/.test(answer.error?.message || "")) Keychain.remove(LOGIN);
    throw new Error(answer.error?.message || "Sign-in failed");
  }
  return { token: answer.id_token, uid: answer.user_id };
}

// Turn the database's typed values back into ordinary ones.
function plain(v) {
  if ("mapValue" in v) return Object.fromEntries(
    Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, plain(x)]));
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(plain);
  if ("integerValue" in v) return Number(v.integerValue);
  return Object.values(v)[0];
}

// All twelve printers, including ones never set up.
function farm(saved) {
  const found = new Map(saved.map(p => [p.id, Object.assign(p, { units: p.units.map(u => u.slots) })]));
  return Array.from({ length: 12 }, (_, i) => found.get("PF" + (i + 1)) || {
    id: "PF" + (i + 1), name: "PF" + (i + 1), plate: "", job: "", prepped: false,
    units: [[0, 1, 2, 3].map(() => ({ color: "" }))] });
}

function text(stack, value, size, color = INK, bold = false) {
  const t = stack.addText(String(value));
  t.font = bold ? Font.boldSystemFont(size) : Font.systemFont(size);
  t.textColor = color;
  t.lineLimit = 1;
  t.minimumScaleFactor = 0.8;
  return t;
}

function row(parent, spacing) {
  const s = parent.addStack();
  s.layoutHorizontally();
  s.centerAlignContent();
  s.spacing = spacing;
  return s;
}

function column(parent, spacing) {
  const s = parent.addStack();
  s.layoutVertically();
  s.spacing = spacing;
  return s;
}

// The printer's first AMS as four numbered color squares.
function slots(parent, printer, size) {
  const line = row(parent, 3);
  printer.units[0].forEach((slot, i) => {
    const square = line.addStack();
    square.size = new Size(size, size);
    square.cornerRadius = 5;
    square.borderWidth = 1;
    square.borderColor = LINE;
    if (slot.color) square.backgroundColor = new Color(slot.color);
    square.centerAlignContent();
    const tag = square.addStack();
    tag.size = new Size(14, 14);
    tag.cornerRadius = 4;
    tag.centerAlignContent();
    // Dark tag on filled slots so the number reads on any color.
    if (slot.color) tag.backgroundColor = new Color("#000000", 0.72);
    text(tag, i + 1, 10, slot.color ? Color.white() : DIM, true);
  });
}

function header(w, title, pages) {
  const line = row(w, 4);
  text(line, "Printer Buddy", 11, INK, true);
  line.addSpacer();
  let note = pages > 1 && page <= pages ? `${title} · ${page}/${pages}` : title;
  if (data.offline) {
    const d = new Date(data.at);
    note = `Offline · as of ${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")}`;
  }
  text(line, note, 11, data.offline ? DIM : OK, true);
}

function build() {
  const w = new ListWidget();
  w.backgroundColor = BG;
  w.setPadding(11, 12, 11, 12);
  if (!data) {
    text(w, "Can't reach Printer Buddy", 13, INK, true);
    text(w, "Open the script in Scriptable to sign in, and check your connection.", 11, DIM).lineLimit = 3;
    return w;
  }
  const printers = [...data.printers].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  if (family === "large") wall(w, printers);
  else prepped(w, printers.filter(p => p.prepped));
  return w;
}

// 3B: prepped printers, three per page.
function prepped(w, ready) {
  header(w, `${ready.length} ready`, Math.ceil(ready.length / 3));
  w.addSpacer(7);
  const shown = ready.slice((page - 1) * 3, page * 3);
  if (!shown.length) text(w, ready.length ? "Nothing more prepped" : "No printers prepped yet", 13, DIM);
  shown.forEach(p => {
    const line = row(w, 8);
    const name = line.addStack();
    name.size = new Size(40, 0);
    text(name, p.name, 15, INK, true);
    name.addSpacer();
    slots(line, p, 28);
    const info = column(line, 0);
    text(info, p.job || "Prepped", 11, INK, true);
    text(info, (p.plate || "No plate set") + (p.units.length > 1 ? ` · +${p.units.length - 1} AMS` : ""), 10, DIM);
    line.addSpacer();
    w.addSpacer(5);
  });
  w.addSpacer();
}

// 4B: every printer, six per page.
function wall(w, printers) {
  const shown = printers.slice((page - 1) * 6, page * 6);
  header(w, shown.length ? `${shown[0].name}–${shown[shown.length - 1].name}` : "No more printers",
    Math.ceil(printers.length / 6));
  w.addSpacer(8);
  for (let i = 0; i < shown.length; i += 2) {
    const line = row(w, 7);
    shown.slice(i, i + 2).forEach(p => {
      const card = column(line, 4);
      card.backgroundColor = CARD;
      card.cornerRadius = 11;
      card.borderWidth = 2;
      card.borderColor = p.prepped ? OK : CARD;
      card.setPadding(7, 7, 7, 7);
      const top = row(card, 4);
      text(top, p.name, 14, INK, true);
      top.addSpacer();
      if (p.prepped) text(top, "✓", 12, OK, true);
      slots(card, p, 28);
      text(card, (p.plate || "No plate set") + (p.units.length > 1 ? ` · +${p.units.length - 1} AMS` : ""), 10, DIM);
    });
    w.addSpacer(7);
  }
  w.addSpacer();
}

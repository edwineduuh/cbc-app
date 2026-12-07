"use client";
/* Python in the browser: Pyodide in a Web Worker. The worker is killed and
   restarted if code runs longer than the time limit (infinite loops). */
const PYODIDE = "https://cdn.jsdelivr.net/pyodide/v0.28.3/full/";
const LIMIT_MS = 5000;

const RUNNER = `
import sys, io, json, traceback
def __run():
    out = io.StringIO()
    old_out, old_in = sys.stdout, sys.stdin
    sys.stdout = out
    sys.stdin = io.StringIO(__stdin)
    ns = {"__name__": "__main__"}
    err = None
    try:
        exec(compile(__src, "main.py", "exec"), ns)
        for a in json.loads(__asserts):
            try:
                exec(a["code"], ns)
            except AssertionError:
                err = {"kind": "assert", "msg": a.get("msg") or "A check failed."}
                break
    except EOFError:
        err = {"kind": "input", "msg": "Your program asked for more input() than it was given."}
    except SyntaxError as e:
        err = {"kind": "error", "msg": f"SyntaxError: {e.msg}", "line": e.lineno}
    except Exception as e:
        tb = traceback.extract_tb(e.__traceback__)
        line = next((f.lineno for f in reversed(tb) if f.filename == "main.py"), None)
        err = {"kind": "error", "msg": f"{type(e).__name__}: {e}", "line": line}
    finally:
        sys.stdout, sys.stdin = old_out, old_in
    return json.dumps({"stdout": out.getvalue(), "error": err})
__run()
`;

const WORKER = `
self.importScripts("${PYODIDE}pyodide.js");
const ready = loadPyodide({ indexURL: "${PYODIDE}" }).then((py) => { self.py = py; postMessage({ type: "ready" }); return py; });
onmessage = async (e) => {
  const py = await ready;
  const { id, code, stdin, asserts } = e.data;
  try {
    py.globals.set("__src", code);
    py.globals.set("__stdin", stdin || "");
    py.globals.set("__asserts", JSON.stringify(asserts || []));
    postMessage({ id, result: JSON.parse(py.runPython(${JSON.stringify(RUNNER)})) });
  } catch (err) {
    postMessage({ id, result: { stdout: "", error: { kind: "error", msg: String(err) } } });
  }
};
`;

let worker = null;
let readyP = null;
let seq = 0;
const listeners = new Set();

function boot() {
  if (worker) return readyP;
  const url = URL.createObjectURL(new Blob([WORKER], { type: "text/javascript" }));
  worker = new Worker(url);
  readyP = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("Python took too long to start. Check your internet and try again.")), 90000);
    worker.addEventListener("message", function once(e) {
      if (e.data?.type === "ready") { clearTimeout(t); worker.removeEventListener("message", once); resolve(); listeners.forEach((f) => f("ready")); }
    });
    worker.addEventListener("error", () => { clearTimeout(t); reject(new Error("Python couldn't start on this device.")); });
  });
  return readyP;
}

export const pythonStatus = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const startPython = () => boot();

/** Run code once. Resolves {stdout, error:{kind,msg,line}|null, timeout?} */
export async function runPython(code, { stdin = "", asserts = [] } = {}) {
  await boot();
  const id = ++seq;
  return new Promise((resolve) => {
    const onMsg = (e) => { if (e.data?.id === id) { clearTimeout(t); worker.removeEventListener("message", onMsg); resolve(e.data.result); } };
    const t = setTimeout(() => {
      worker.removeEventListener("message", onMsg);
      worker.terminate(); worker = null; readyP = null;            // restart next time
      resolve({ stdout: "", error: { kind: "timeout", msg: "Your code ran for more than 5 seconds - is there a loop that never ends?" }, timeout: true });
    }, LIMIT_MS);
    worker.addEventListener("message", onMsg);
    worker.postMessage({ id, code, stdin, asserts });
  });
}

const norm = (s) => String(s || "").replace(/\r\n/g, "\n").split("\n").map((l) => l.replace(/\s+$/, "")).join("\n").trim();

/** Run every test of a lesson. Returns [{ok, msg, got?, expected?}] */
export async function checkPython(code, tests) {
  const out = [];
  for (const t of tests) {
    if (t.type === "code_has") {
      out.push({ ok: new RegExp(t.pattern).test(code), msg: t.msg });
      continue;
    }
    const r = await runPython(code, { stdin: t.input || "", asserts: t.type === "assert" ? [t] : [] });
    if (r.error && r.error.kind !== "assert") { out.push({ ok: false, msg: r.error.msg, line: r.error.line, input: t.input }); if (r.timeout) break; continue; }
    if (t.type === "assert") out.push({ ok: !r.error, msg: t.msg, input: t.input });
    else if (t.type === "output") out.push({ ok: norm(r.stdout) === norm(t.expect), msg: t.input ? `With input ${t.input.split("\n").join(", ")}` : "Output", expected: t.expect, got: r.stdout, input: t.input });
    else if (t.type === "contains") out.push({ ok: norm(r.stdout).includes(norm(t.expect)), msg: `Output should include "${t.expect}"`, got: r.stdout, input: t.input });
  }
  return out;
}

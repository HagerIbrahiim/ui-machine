"""Shows what Claude is doing inside the builder, live, in plain lines. Only reads. Add --once to print the last job and stop."""
import glob, json, os, sys, time
once = "--once" in sys.argv
def newest(): return max(glob.glob("/jobs/*/claude.jsonl"), key=os.path.getmtime, default=None)
def cut(s, n=220): s = " ".join(str(s).split()); return s if len(s) <= n else s[:n] + "..."
def show(line):
    """Prints one event. Returns True when Claude has finished."""
    try: e = json.loads(line)
    except ValueError: return False
    if e.get("type") == "result":
        print(f"=== Claude finished: {e.get('num_turns')} steps, {round(e.get('duration_ms', 0)/60000, 1)} min ===\n", flush=True); return True
    m = e.get("message"); c = m.get("content") if isinstance(m, dict) else None
    for b in c if isinstance(c, list) else []:
        if b.get("type") == "text" and e["type"] == "assistant": print("CLAUDE  " + cut(b["text"], 600), flush=True)
        elif b.get("type") == "tool_use":
            i = b["input"]; print(f"{b['name']:<7} " + cut(i.get("description") or i.get("file_path") or i.get("command") or i.get("pattern") or i.get("skill") or ""), flush=True)
        elif b.get("type") == "tool_result" and b.get("is_error"): print("  ! failed: " + cut(b.get("content"), 200), flush=True)
    return False
done = None
try:
    while True:
        f = newest()
        if not f or f == done:
            if once: break
            time.sleep(3); continue
        print(f"=== job {f.split('/')[2]} ===", flush=True); buf = ""
        with open(f, encoding="utf-8") as h:
            while True:
                part = h.readline()
                if part:
                    buf += part
                    if buf.endswith("\n"):
                        end = show(buf); buf = ""
                        if end: break
                elif once or newest() != f: break
                else: time.sleep(1)
        done = f
        if once: break
        print("waiting for the next job... (Ctrl+C to close)", flush=True)
except KeyboardInterrupt: pass

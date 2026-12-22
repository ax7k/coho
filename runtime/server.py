"""Loopback-only application host. One model instance per family serves all release ports."""
import argparse
import importlib.util
import json
import gc
import os
import re
import subprocess
import sys
import threading
import time
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit, parse_qs
from engines import Aya, Nano, ROOT, LOCAL
from vision import Vision, read_input
from matching import PairCache, ReviewModel

BASE = 18748
APPS = {"Coho": -8}
# The app's earlier names. Old launchers pass them and an older copy that is still running reports them.
FORMER = {"Hushcut": "Coho", "Hushere": "Coho"}
ENGINES = {"Coho": Nano(), "Crosscheck": Aya()}
VISION = Vision()
GPU = threading.Lock()
PAIRS = PairCache()
PDF_SLOT = threading.BoundedSemaphore(1)
WARMING = set()
WARM_GUARD = threading.Lock()
MIME = {".css":"text/css", ".js":"text/javascript", ".html":"text/html",
        ".json":"application/json", ".svg":"image/svg+xml", ".wav":"audio/wav",
        ".woff2":"font/woff2", ".png":"image/png", ".jpg":"image/jpeg", ".ico":"image/x-icon",
        ".mp4":"video/mp4", ".mjs":"text/javascript", ".wasm":"application/wasm", ".pdf":"application/pdf"}


def free_gpu():
    gc.collect()
    if "torch" in sys.modules:
        import torch
        if torch.cuda.is_available():
            torch.cuda.empty_cache()


def prepare_small_models():
    if VISION.model is not None:
        VISION.close()
        free_gpu()


def ensure_warm(app, explicit=False):
    """On opening an editor, overlap its initial model load with file selection.
    Existing scan work takes priority. Never unload a vision model on a page visit.
    """
    engine = ENGINES[app]
    with WARM_GUARD:
        if app in WARMING or not engine.available():
            return
        if (getattr(engine, "model", None) is not None or
            (getattr(engine, "proc", None) is not None and engine.proc.poll() is None)):
            return
        if VISION.model is not None and not explicit:
            return
        WARMING.add(app)
    def warm():
        try:
            with GPU:
                if VISION.model is not None and not explicit:
                    return
                with engine.lock:
                    prepare_small_models()
                    engine._load()
        except Exception as exc:
            print(f"{app} warm-up skipped ({type(exc).__name__}). First request will retry.",flush=True)
        finally:
            with WARM_GUARD:
                WARMING.discard(app)
    threading.Thread(target=warm,daemon=True).start()


def url(port):
    return f"http://127.0.0.1:{port}"


def releases():
    for app, offset in APPS.items():
        for folder in sorted((ROOT / app).glob("v[1-9]"),reverse=True):
            if (folder / "web/index.html").is_file():
                yield app, folder.name, BASE + offset + int(folder.name[1:])


def module(folder, name):
    spec = importlib.util.spec_from_file_location(f"{folder.parent.name}_{folder.name}_{name}", folder / (name+".py"))
    obj = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = obj
    spec.loader.exec_module(obj)
    return obj


def read_pdf(payload, query):
    params = parse_qs(query,keep_blank_values=True)
    which = params.get("page", ["1"])[0]
    kind = params.get("kind", ["invoice"])[0]
    if not re.fullmatch(r"[1-9][0-9]?",which) or kind not in ("po","purchase_order","invoice"):
        raise ValueError("Choose a valid document and page number.")
    if not payload.startswith(b"%PDF-"):
        raise ValueError("Choose a PDF file.")
    with PDF_SLOT:
        try:
            proc = subprocess.run([sys.executable,"-I","-B",str(ROOT/"runtime"/"pdf_worker.py"),which,kind],
                                  input=payload, capture_output=True,timeout=15,
                                  creationflags=getattr(subprocess,"CREATE_NO_WINDOW",0))
            if proc.returncode:
                raise ValueError("Could not render this PDF. Try a page image.")
            result=json.loads(proc.stdout)
        except subprocess.TimeoutExpired:
            raise ValueError("The PDF took too long to open. Try a smaller file.") from None
    if "error" in result:
        raise ValueError(result["error"])
    return result


def make_handler(app, version, port, catalog, agent_db=None):
    folder = ROOT / app / version if app else ROOT / "runtime"
    webroot = (folder / "web").resolve()
    engine = ENGINES.get(app)
    review_module = module(folder,"review") if app=="Crosscheck" else None
    reviewer = review_module.review if review_module else None
    # The simulator belongs to v9 alone. Older versions and standard reviews
    # never open its database, even when it is unavailable.
    agent = None
    agent_lock = threading.Lock()
    def procurement():
        nonlocal agent
        with agent_lock:
            if agent is None:
                path = agent_db or ROOT / "work" / "crosscheck-v9.sqlite3"
                erp = module(folder,"enterprise").Enterprise(path)
                agent = module(folder,"agent").Agent(erp,review_module)
            return agent

    def predict(*args, **kwargs):
        with GPU:
            prepare_small_models()
            return engine.generate(*args, **kwargs)
    headers = module(folder,"headers") if app=="Crosscheck" and (folder/"headers.py").is_file() else None
    extra = module(folder,"extras") if (folder/"extras.py").is_file() else None
    busy = threading.BoundedSemaphore(2)
    class Handler(BaseHTTPRequestHandler):
        server_version = "LocalDemo/1"
        sys_version = ""
        timeout = 30

        def log_message(self, *args):
            pass  # Never log user data or request URLs.

        def send_data(self, data, mime, status=200):
            self.send_response(status)
            self.send_header("Content-Type",mime)
            self.send_header("Content-Length",str(len(data)))
            self.send_header("Cache-Control","no-store")
            self.send_header("Referrer-Policy","no-referrer")
            self.send_header("X-Content-Type-Options","nosniff")
            self.send_header("Cross-Origin-Resource-Policy","same-origin")
            self.send_header("Content-Security-Policy",
                "default-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; "
                "img-src 'self' data: blob:; media-src 'self' blob:; worker-src 'self' blob:; "
                "object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(data)

        def data(self, obj, status=200):
            self.send_data(json.dumps(obj,ensure_ascii=True,allow_nan=False).encode(), "application/json", status)

        def valid(self):
            return (self.headers.get("Host")==f"127.0.0.1:{port}" and
                    self.headers.get("Origin",url(port))==url(port))

        def do_GET(self):
            if not self.valid():
                return self.data({"error":"Use this app’s local address."},403)
            path = urlsplit(self.path).path
            if not app and path=="/guide.pdf":
                # A guide that still has an earlier file name is served too.
                guide=next(iter(sorted(ROOT.glob("Coho-and-Crosscheck-v[1-9].pdf"),reverse=True) or
                                sorted(ROOT.glob("Hushere-and-Crosscheck-v[1-9].pdf"),reverse=True) or
                                sorted(ROOT.glob("Hushcut-and-Crosscheck-v[1-9].pdf"),reverse=True)),None)
                if guide and guide.is_file() and guide.resolve().parent==ROOT.resolve():
                    return self.send_data(guide.read_bytes(),"application/pdf")
                return self.data({"error":"The product guide is missing from this copy."},404)
            if path=="/api/status":
                if not engine:
                    return self.data(dict(host="local-cohere-demos",releases=catalog))
                return self.data(dict(app=app,version=version,model=engine.name,device=engine.device,
                                      ready=engine.available()))
            if path=="/":
                if version >= "v4" and self.command=="GET" and self.headers.get("Sec-Fetch-Dest")=="document":
                    ensure_warm(app)
                path="/index.html"
            if not re.fullmatch(r"/[A-Za-z0-9][A-Za-z0-9_./-]*",path):
                return self.data({"error":"Not found"},404)
            file = (webroot/path[1:]).resolve()
            if file.suffix not in MIME or not file.is_relative_to(webroot) or not file.is_file():
                return self.data({"error":"Not found"},404)
            self.send_data(file.read_bytes(),MIME[file.suffix])
        do_HEAD = do_GET

        def do_POST(self):
            if not self.valid() or self.headers.get("Sec-Fetch-Site","same-origin") not in ("same-origin","none"):
                return self.data({"error":"Local requests only."},403)
            if not engine:
                return self.data({"error":"Not found."},404)
            if not busy.acquire(blocking=False):
                return self.data({"error":"The local engine is busy. Try again shortly."},429)
            try:
                route = urlsplit(self.path)
                n = self.headers.get("Content-Length","")
                limit = 5_800_000 if app=="Coho" else 120_000
                if extra:
                    limit = extra.limits.get(route.path,limit)
                scan = app=="Crosscheck" and version>="v3" and route.path=="/api/import/scan"
                pdf = app=="Crosscheck" and version>="v5" and route.path=="/api/import/pdf"
                if pdf:
                    limit=10*1024*1024
                if scan:
                    limit = 8_390_000
                if not n.isdecimal() or len(n)>9 or not 1 <= int(n) <= limit or self.headers.get("Transfer-Encoding"):
                    return self.data({"error":"Empty or oversized input."},413)
                payload = self.rfile.read(int(n))
                if len(payload)!=int(n):
                    return self.data({"error":"Incomplete data."},400)
                t = time.perf_counter()
                if route.path=="/api/transcribe" and app=="Coho":
                    with GPU:
                        prepare_small_models()
                        result = engine.transcribe(payload,parse_qs(route.query).get("language",[None])[0])
                elif reviewer and version=="v9" and route.path.startswith("/api/agent/"):
                    if self.headers.get_content_type()!="application/json":
                        return self.data({"error":"Send JSON."},415)
                    action=route.path.removeprefix("/api/agent/")
                    if action not in {"start","step","cancel","approve","queue"}:
                        return self.data({"error":"Unknown simulation action."},404)
                    result=procurement().handle(action,json.loads(payload.decode("utf8")),
                                                self.headers.get("X-Review-Session"),predict)
                elif route.path=="/api/review" and reviewer:
                    if self.headers.get_content_type()!="application/json":
                        return self.data({"error":"Send JSON."},415)
                    document = json.loads(payload.decode("utf8"))
                    if version >= "v4":
                        predictor=ReviewModel(PAIRS,self.headers.get("X-Review-Session"),version,predict)
                        result = reviewer(document,predictor)
                        result["inference"] = {"calls": predictor.calls, "reused":predictor.reused}
                    else:
                        with GPU:
                            prepare_small_models()
                            result = reviewer(document,engine.generate)
                elif pdf:
                    if self.headers.get_content_type()!="application/pdf":
                        return self.data({"error":"Send a PDF file."},415)
                    result=read_pdf(payload,route.query)
                elif scan:
                    with GPU:
                        image,kind = read_input(payload)
                        if VISION.model is None:
                            ENGINES["Crosscheck"].close()
                            ENGINES["Coho"].model = None
                            ENGINES["Coho"].device = "Local"
                            free_gpu()
                        result = VISION.scan(image,kind)
                        if headers is not None:
                            headers.recheck(result, image, kind, VISION.read)
                elif extra and route.path in extra.limits:
                    result = extra.handle(route.path, payload, engine)
                else:
                    return self.data({"error":"Not found."},404)
                result["elapsed_ms"] = round((time.perf_counter()-t)*1000)
                self.data(result)
            except (ValueError,RecursionError,UnicodeError) as exc:
                self.data({"error":str(exc) if type(exc) is ValueError else "Check the input format."},400)
            except (ConnectionError,TimeoutError):
                return
            except Exception as exc:
                print(f"{app} {version} processing error: {type(exc).__name__}",flush=True)
                self.data({"error":"Local processing failed. Check the model setup and available memory."},500)
            finally:
                busy.release()
    def trim_runs():
        if agent is not None:
            agent.trim()
    Handler.trim_runs = staticmethod(trim_runs)
    return Handler


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("app",nargs="?",type=lambda name:FORMER.get(name,name),choices=list(APPS))
    parser.add_argument("version",nargs="?")
    parser.add_argument("--headless",action="store_true")
    parser.add_argument("--warm",action="store_true")
    parser.add_argument("--agent-db",type=Path,help="Use an isolated v9 simulation database for testing.")
    args=parser.parse_args()
    catalog=[dict(app=a,version=v,port=p) for a,v,p in releases()]
    target = next((c["port"] for c in catalog if args.app==c["app"] and args.version in (None,c["version"])),BASE)
    def launch():
        print("Open",url(target),flush=True)
        if not args.headless:
            webbrowser.open(url(target))
    try:
        with LOCAL.open(url(BASE)+"/api/status", timeout=.6) as r:
            current=json.load(r)
        if current.get("app") in ("Coho",*FORMER) and current.get("version")=="v8":
            launch()
            return
    except (OSError,ValueError):
        pass
    servers=[]
    # A page asks for all of its files at once. The usual queue of 5 refused some of them, and the page never started.
    ThreadingHTTPServer.request_queue_size=64
    try:
        for c in catalog:
            port=c["port"]
            handler=make_handler(**c,catalog=catalog,agent_db=args.agent_db)
            server=ThreadingHTTPServer(("127.0.0.1",port),handler)
            servers.append(server)
            threading.Thread(target=server.serve_forever,daemon=True).start()
        print("Coho running. Keep this window open. Ctrl+C stops all apps.",flush=True)
        launch()
        if args.warm:
            for app in APPS:
                ensure_warm(app,explicit=True)
        while True:
            time.sleep(5)
            PAIRS.trim()
            for server in servers:
                server.RequestHandlerClass.trim_runs()
    except KeyboardInterrupt:
        pass
    finally:
        for server in servers:
            server.shutdown()
            server.server_close()
        ENGINES["Crosscheck"].close()

if __name__=="__main__":
    main()
